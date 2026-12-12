"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ControlSidebar } from "@/components/control-sidebar";
import type { ThemeKey } from "@/components/theme-switcher";
import { HOKUSAI, TWILIGHT } from "@/engine/palette";
import { renderScene } from "@/engine/renderer";
import { createScene, resizeScene, updateScene } from "@/engine/scene";
import { createSeaPatternCache } from "@/engine/sea";
import {
  computeBurstIntensity,
  createGlitchState,
  loadTentaclesImage,
} from "@/engine/tentacles";
import type {
  GlitchParams,
  Palette,
  SceneLook,
  SceneState,
  SkyMode,
  SunAnimationParams,
} from "@/engine/types";
import {
  LEGACY_THEME_STORAGE_KEY,
  SITE_THEME_CHANGE_EVENT,
  SITE_THEME_STORAGE_KEY,
  applySiteTheme,
  isSiteTheme,
  readStoredSiteTheme,
  resolveSiteTheme,
  setStoredSiteTheme,
} from "@/lib/site-theme";

const MAX_DAY_CANVAS_DPR = 2;
// Night runs the per-pixel creature glitch (a CPU readback). Readback cost scales
// with pixel count (~DPR²); the glitch is intentionally lossy, so a lower internal
// resolution is imperceptible while cutting the read area substantially on 2× displays.
const MAX_NIGHT_CANVAS_DPR = 1.5;
const DAY_FRAME_INTERVAL = 1000 / 30;
// Night now runs at the same cadence as day so the waves are equally smooth; the
// glitch is cheap enough after confining it to the creature's footprint.
const NIGHT_FRAME_INTERVAL = 1000 / 30;
const FRAME_INTERVAL_TOLERANCE = 4;
const IS_DEV = process.env.NODE_ENV === "development";

const THEME_PALETTES: Record<ThemeKey, Palette> = {
  hokusai: HOKUSAI,
  twilight: TWILIGHT,
};

interface ThemeSettings {
  waveScale: number;
  sunAnimations: SunAnimationParams;
  glitchParams: GlitchParams;
}

const PRODUCTION_SETTINGS: Record<ThemeKey, ThemeSettings> = {
  hokusai: {
    waveScale: 1,
    sunAnimations: {
      // All off: the sun is a still picture; only the sea moves.
      pulsingGlow: {
        enabled: false,
        speed: 0.5,
        intensity: 0.4,
      },
      radiatingRings: {
        enabled: false,
        speed: 1.8,
        intensity: 0.85,
      },
      rotation: {
        enabled: false,
        speed: 0.1,
      },
      shimmer: {
        enabled: false,
        intensity: 0.35,
      },
    },
    glitchParams: {
      burstBase: 0.15,
      burstPeak: 1,
      burstThreshold: 0.35,
      displacement: 60,
      chromaticOffset: 30,
      scanLines: 0.65,
      blockCount: 14,
      alienColors: 0.5,
      edgeFringe: 0.5,
    },
  },
  twilight: {
    waveScale: 1,
    sunAnimations: {
      pulsingGlow: {
        enabled: false,
        speed: 0.5,
        intensity: 0.5,
      },
      radiatingRings: {
        enabled: false,
        speed: 0.3,
        intensity: 0.5,
      },
      rotation: {
        enabled: false,
        speed: 0.5,
      },
      shimmer: {
        enabled: false,
        intensity: 0.5,
      },
    },
    glitchParams: {
      // Idle a little above the original 0.42, with surges that overdrive
      // well past the original 1.0 ceiling.
      burstBase: 0.54,
      burstPeak: 1.7,
      burstThreshold: 0.18,
      displacement: 77,
      chromaticOffset: 80,
      scanLines: 0.86,
      blockCount: 8,
      alienColors: 0.57,
      edgeFringe: 0.57,
    },
  },
};

/**
 * The vivid look (the standalone artwork) keeps the day sun alive: a pulsing
 * glow, rings radiating out across the sky, and a shimmer.
 */
const VIVID_DAY_SUN_ANIMATIONS: SunAnimationParams = {
  pulsingGlow: {
    enabled: true,
    speed: 0.7,
    intensity: 0.95,
  },
  radiatingRings: {
    enabled: true,
    speed: 1.8,
    intensity: 0.85,
  },
  rotation: {
    enabled: false,
    speed: 0.1,
  },
  shimmer: {
    enabled: true,
    intensity: 1,
  },
};

function getSettings(look: SceneLook, key: ThemeKey): ThemeSettings {
  const settings = PRODUCTION_SETTINGS[key];
  if (look === "vivid" && key === "hokusai") {
    return { ...settings, sunAnimations: VIVID_DAY_SUN_ANIMATIONS };
  }
  return settings;
}

function getCanvasDpr(skyMode: SkyMode): number {
  const maxDpr =
    skyMode === "night" ? MAX_NIGHT_CANVAS_DPR : MAX_DAY_CANVAS_DPR;
  return Math.min(window.devicePixelRatio || 1, maxDpr);
}

function getFrameInterval(skyMode: SkyMode): number {
  return skyMode === "night" ? NIGHT_FRAME_INTERVAL : DAY_FRAME_INTERVAL;
}

function skyModeFromTheme(key: ThemeKey): SkyMode {
  return key === "twilight" ? "night" : "day";
}

type SeascapeCanvasProps = {
  /** "calm" (default) is the homepage backdrop; "vivid" is the artwork. */
  look?: SceneLook;
  /** Called with the horizon's y (logical px from the canvas top) after every
   *  scene build: first paint, theme change and resize. */
  onHorizon?: (horizonY: number) => void;
};

export function SeascapeCanvas({
  look = "calm",
  onHorizon,
}: SeascapeCanvasProps = {}) {
  const initialSettings = getSettings(look, "hokusai");
  const lookRef = useRef<SceneLook>(look);
  lookRef.current = look;
  const onHorizonRef = useRef(onHorizon);
  onHorizonRef.current = onHorizon;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const sceneRef = useRef<SceneState | null>(null);
  const rafRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const pausedRef = useRef(false);
  const paletteRef = useRef<Palette>(HOKUSAI);
  const waveScaleRef = useRef<number>(initialSettings.waveScale);
  const sunAnimationsRef = useRef<SunAnimationParams>(
    initialSettings.sunAnimations,
  );
  const skyModeRef = useRef<SkyMode>("day");
  const tentaclesImgRef = useRef<HTMLImageElement | null>(null);
  const glitchParamsRef = useRef<GlitchParams>(initialSettings.glitchParams);
  const [activeTheme, setActiveTheme] = useState<ThemeKey>("hokusai");
  const [waveScale, setWaveScale] = useState(initialSettings.waveScale);
  const [sunAnimations, setSunAnimations] = useState<SunAnimationParams>(
    initialSettings.sunAnimations,
  );
  const [glitchParams, setGlitchParams] = useState<GlitchParams>(
    initialSettings.glitchParams,
  );

  const attachTentacleGlitch = useCallback(() => {
    const scene = sceneRef.current;
    const img = tentaclesImgRef.current;
    if (!scene) return;

    if (!img || scene.config.skyMode !== "night") {
      scene.tentacleGlitch = null;
      return;
    }

    const { width, height } = scene.config.dimensions;
    const horizonBaseY = scene.config.horizonRatio * height;
    scene.tentacleGlitch = createGlitchState(img, width, height, horizonBaseY);
    scene.tentacleGlitch.params = glitchParamsRef.current;
  }, []);

  const reportHorizon = useCallback(() => {
    const config = sceneRef.current?.config;
    if (!config) return;
    onHorizonRef.current?.(config.horizonRatio * config.dimensions.height);
  }, []);

  const preserveSunAnimations = useCallback(() => {
    if (sceneRef.current?.sunOverlayConfig) {
      sceneRef.current.sunOverlayConfig.animations = sunAnimationsRef.current;
    }
  }, []);

  const applyTheme = useCallback(
    (key: ThemeKey, keepSeed = true) => {
      const settings = getSettings(lookRef.current, key);
      const palette = THEME_PALETTES[key];
      paletteRef.current = palette;
      skyModeRef.current = skyModeFromTheme(key);
      waveScaleRef.current = settings.waveScale;
      sunAnimationsRef.current = settings.sunAnimations;
      glitchParamsRef.current = settings.glitchParams;
      setActiveTheme(key);
      setWaveScale(settings.waveScale);
      setSunAnimations(settings.sunAnimations);
      setGlitchParams(settings.glitchParams);

      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const dpr = getCanvasDpr(skyModeRef.current);
      const nextWidth = Math.round(rect.width * dpr);
      const nextHeight = Math.round(rect.height * dpr);
      if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
        canvas.width = nextWidth;
        canvas.height = nextHeight;
      }

      const ctx =
        ctxRef.current ??
        canvas.getContext("2d", {
          alpha: false,
        });
      if (!ctx) return;
      ctxRef.current = ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const seed = keepSeed ? sceneRef.current?.config.seed : undefined;
      sceneRef.current = createScene(
        { width: rect.width, height: rect.height },
        seed,
        palette,
        settings.waveScale,
        skyModeRef.current,
        dpr,
        lookRef.current,
      );
      preserveSunAnimations();
      attachTentacleGlitch();
      reportHorizon();
    },
    [attachTentacleGlitch, preserveSunAnimations, reportHorizon],
  );

  const initScene = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    const dpr = getCanvasDpr(skyModeRef.current);

    // Phones fire resize whenever the browser toolbar slides in or out on
    // scroll, but the canvas is sized in lvh, so nothing actually changed.
    // Rebuilding anyway stalls a frame and restarts the waves mid-scroll.
    const current = sceneRef.current;
    if (
      current &&
      Math.round(current.config.dimensions.width) === Math.round(width) &&
      Math.round(current.config.dimensions.height) === Math.round(height) &&
      current.config.renderScale === dpr
    ) {
      return;
    }

    const nextWidth = Math.round(width * dpr);
    const nextHeight = Math.round(height * dpr);
    if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
      canvas.width = nextWidth;
      canvas.height = nextHeight;
    }

    const ctx =
      ctxRef.current ??
      canvas.getContext("2d", {
        alpha: false,
      });
    if (!ctx) return;
    ctxRef.current = ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (current) {
      current.config.renderScale = dpr;
      const resized = resizeScene(current, { width, height });
      // Keep the sea's clock running so a real resize doesn't snap the waves
      // back to their opening positions.
      resized.time = current.time;
      sceneRef.current = resized;
    } else {
      sceneRef.current = createScene(
        { width, height },
        undefined,
        paletteRef.current,
        waveScaleRef.current,
        skyModeRef.current,
        dpr,
        lookRef.current,
      );
    }
    preserveSunAnimations();
    attachTentacleGlitch();
    reportHorizon();
  }, [attachTentacleGlitch, preserveSunAnimations, reportHorizon]);

  const handleThemeChange = useCallback((_palette: Palette, key: ThemeKey) => {
    setStoredSiteTheme(key);
  }, []);

  const handleWaveScaleChange = useCallback((value: number) => {
    waveScaleRef.current = value;
    setWaveScale(value);
    if (sceneRef.current) {
      sceneRef.current.config.waveScale = value;
      const { dimensions, horizonRatio, palette } = sceneRef.current.config;
      const horizonBaseY = horizonRatio * dimensions.height;
      sceneRef.current.seaPatternCache = createSeaPatternCache(
        dimensions,
        horizonBaseY,
        palette,
        value,
        sceneRef.current.config.renderScale,
        sceneRef.current.config.look,
      );
    }
  }, []);

  const handleSunAnimationChange = useCallback((params: SunAnimationParams) => {
    sunAnimationsRef.current = params;
    setSunAnimations(params);
    if (sceneRef.current?.sunOverlayConfig) {
      sceneRef.current.sunOverlayConfig.animations = params;
    }
  }, []);

  const handleGlitchParamChange = useCallback((params: GlitchParams) => {
    glitchParamsRef.current = params;
    setGlitchParams(params);
    if (sceneRef.current?.tentacleGlitch) {
      sceneRef.current.tentacleGlitch.params = params;
    }
  }, []);

  useEffect(() => {
    loadTentaclesImage().then((img) => {
      tentaclesImgRef.current = img;
      attachTentacleGlitch();
    });
  }, [attachTentacleGlitch]);

  useEffect(() => {
    const initialTheme = resolveSiteTheme();
    applySiteTheme(initialTheme);
    applyTheme(initialTheme, false);

    const handleSiteThemeChange = (event: Event) => {
      const nextTheme =
        (event as CustomEvent<{ theme?: string }>).detail?.theme ?? null;
      if (isSiteTheme(nextTheme)) {
        applyTheme(nextTheme);
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (
        event.key !== SITE_THEME_STORAGE_KEY &&
        event.key !== LEGACY_THEME_STORAGE_KEY
      ) {
        return;
      }

      const nextTheme = resolveSiteTheme();
      applySiteTheme(nextTheme);
      applyTheme(nextTheme);
    };

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemThemeChange = () => {
      if (readStoredSiteTheme()) return;
      const nextTheme = resolveSiteTheme();
      applySiteTheme(nextTheme);
      applyTheme(nextTheme);
    };

    window.addEventListener(SITE_THEME_CHANGE_EVENT, handleSiteThemeChange);
    window.addEventListener("storage", handleStorage);
    mediaQuery.addEventListener("change", handleSystemThemeChange);
    return () => {
      window.removeEventListener(
        SITE_THEME_CHANGE_EVENT,
        handleSiteThemeChange,
      );
      window.removeEventListener("storage", handleStorage);
      mediaQuery.removeEventListener("change", handleSystemThemeChange);
    };
  }, [applyTheme]);

  useEffect(() => {
    initScene();

    // One rebuild per frame at most while a window is being dragged.
    let resizeFrame = 0;
    const handleResize = () => {
      if (resizeFrame) return;
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = 0;
        initScene();
      });
    };

    window.addEventListener("resize", handleResize);

    const animate = (timestamp: number) => {
      if (document.hidden || pausedRef.current) {
        lastTimeRef.current = timestamp;
        rafRef.current = requestAnimationFrame(animate);
        return;
      }

      // Screen refreshes land a hair under or over the target interval, so
      // comparing against it exactly skips every other eligible frame (30fps
      // became ~22fps). The tolerance lets the frame that is due go through.
      const frameInterval =
        getFrameInterval(skyModeRef.current) - FRAME_INTERVAL_TOLERANCE;
      if (
        lastTimeRef.current &&
        timestamp - lastTimeRef.current < frameInterval
      ) {
        rafRef.current = requestAnimationFrame(animate);
        return;
      }

      const canvas = canvasRef.current;
      const scene = sceneRef.current;
      if (!canvas || !scene) {
        rafRef.current = requestAnimationFrame(animate);
        return;
      }

      const ctx = ctxRef.current;
      if (!ctx) return;

      const deltaTime = lastTimeRef.current
        ? Math.min((timestamp - lastTimeRef.current) / 1000, 0.05)
        : 0.016;
      lastTimeRef.current = timestamp;

      updateScene(scene, deltaTime);

      const dpr = getCanvasDpr(scene.config.skyMode);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderScene(ctx, scene);

      rafRef.current = requestAnimationFrame(animate);
    };

    rafRef.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener("resize", handleResize);
      cancelAnimationFrame(resizeFrame);
      cancelAnimationFrame(rafRef.current);
    };
  }, [initScene]);

  // Dev-only hook for exporting a seamless loop (see
  // scripts/export-seascape-loop.mjs). Pauses the live animation and renders
  // exact frames on demand with every motion locked to `loopDuration`.
  useEffect(() => {
    if (!IS_DEV) return;
    const host = window as unknown as { __seascape?: unknown };
    host.__seascape = {
      renderFrame(time: number, loopDuration?: number) {
        const scene = sceneRef.current;
        const ctx = ctxRef.current;
        if (!scene || !ctx) return null;
        pausedRef.current = true;
        scene.time = time;
        scene.config.loopDuration = loopDuration;
        const dpr = getCanvasDpr(scene.config.skyMode);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderScene(ctx, scene);
        return canvasRef.current;
      },
      burstAt(time: number, loopDuration?: number) {
        const scene = sceneRef.current;
        if (!scene?.noiseCache) return null;
        return computeBurstIntensity(
          time,
          scene.noiseCache.noise2D,
          glitchParamsRef.current,
          loopDuration,
        );
      },
      resume() {
        if (sceneRef.current) sceneRef.current.config.loopDuration = undefined;
        pausedRef.current = false;
      },
    };
    return () => {
      host.__seascape = undefined;
    };
  }, []);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-label="Animated ukiyo-e seascape"
        className="block h-full w-full cursor-default"
      />
      {IS_DEV && (
        <ControlSidebar
          activeTheme={activeTheme}
          onThemeChange={handleThemeChange}
          waveScale={waveScale}
          onWaveScaleChange={handleWaveScaleChange}
          sunAnimations={sunAnimations}
          onSunAnimationChange={handleSunAnimationChange}
          glitchParams={glitchParams}
          onGlitchParamChange={handleGlitchParamChange}
        />
      )}
    </>
  );
}
