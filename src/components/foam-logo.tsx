"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { SiteTheme } from "@/lib/site-theme";

/**
 * The homepage logo as a 3D foam boat-key float (modelled in Blender from the
 * logo's own SVG outlines — see design/logo-3d). It rests at a slight angle,
 * bobs gently, and can be nudged around with a mouse or a finger: it tilts a
 * limited amount toward the drag and wobbles back when released.
 *
 * It is lit from wherever the scene's sun (day) or moon (night) sits on screen,
 * so it belongs to the seascape behind it rather than floating on top of it.
 *
 * three.js is imported lazily inside the effect so it never lands in the shared
 * bundle for the rest of the site.
 */

const MODEL_URL = "/models/jason-makes-foam.glb";

// How far the logo can be pushed (radians). tanh() eases into these limits, so
// it resists more the further it is dragged instead of hitting a hard stop.
const MAX_YAW = 0.6;
const MAX_PITCH = 0.42;
// Resting attitude: turned well round so the left edge (J, M) comes forward.
const REST_YAW = 0.51;
const REST_PITCH = 0.2;
// Turning and pitching together slants the wordmark uphill; this rolls it
// back so its centre line sits level with the nav bar beside it.
const REST_ROLL = -0.11;
// Colourways: [face, sides]. `null` face = the baked ivory skin with its nicks.
const PALETTES = {
  "ivory / orange": [null, 0xe45c1e],
  "orange / ivory": [0xe8601f, 0xece0ca],
  "orange / navy": [0xe8601f, 0x0b142d],
  "deep red / ivory": [0xb93a14, 0xece0ca],
  "sun yellow / orange": [0xf2b233, 0xc8440f],
  "navy / orange": [0x0b142d, 0xe45c1e],
} as const;
type PaletteName = keyof typeof PALETTES;
const REST_PALETTE: PaletteName = "sun yellow / orange";

// Dev-only tuning panel state (see FoamLogoTuner). Kept on globalThis so the
// running render loop and a hot-reloaded panel always share one object.
type Tune = {
  yaw: number;
  pitch: number;
  roll: number;
  zoom: number;
  palette: PaletteName;
  dirty: boolean;
};
const tuneHost = globalThis as typeof globalThis & { __foamLogoTune?: Tune };
if (!tuneHost.__foamLogoTune) {
  tuneHost.__foamLogoTune = {
    yaw: REST_YAW,
    pitch: REST_PITCH,
    roll: REST_ROLL,
    zoom: 1,
    palette: REST_PALETTE,
    dirty: false,
  };
}
const tune: Tune = tuneHost.__foamLogoTune;

// How far it leans toward a mouse that is merely hovering over it.
const HOVER_YAW = 0.24;
const HOVER_PITCH = 0.18;

// World-space framing. The logo is 4.0 × 2.19 units; the frame leaves room for
// it to swing without clipping.
const FRAME_W = 4.9;
const FRAME_H = 3.1;
const FOV = 26;
// The idle bob only needs the seascape's own cadence; full frame rate is kept
// for when the logo is actually being moved.
const IDLE_FRAME_INTERVAL = 1000 / 30;

interface LightRig {
  /** Where the sun/moon sits, as a fraction of the viewport. */
  body: { x: number; y: number };
  key: number;
  keyColor: number;
  sky: number;
  ground: number;
  hemi: number;
  env: number;
  shadow: string;
}

// Body positions mirror the seascape engine (dot-sky.ts): the sun sits low and
// right, the crescent moon low and left; the horizon is at ~51% of the height.
const RIGS: Record<SiteTheme, LightRig> = {
  hokusai: {
    body: { x: 0.75, y: 0.45 },
    key: 2.6,
    keyColor: 0xfff0d2,
    sky: 0xdcebff,
    ground: 0xf0cfa4,
    hemi: 1.05,
    env: 0.55,
    shadow: "rgba(10, 22, 48, 0.38)",
  },
  twilight: {
    body: { x: 0.25, y: 0.37 },
    key: 1.7,
    keyColor: 0xffdf9e, // the scene's moon is gold
    sky: 0x33457a,
    ground: 0x0a1020,
    hemi: 0.5,
    env: 0.14,
    shadow: "rgba(0, 0, 0, 0.55)",
  },
};

function currentTheme(): SiteTheme {
  return document.documentElement.dataset.theme === "twilight"
    ? "twilight"
    : "hokusai";
}

export default function FoamLogo() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    let disposed = false;
    let cleanup = () => {};

    (async () => {
      // Let the seascape get its first frames out before loading any of this.
      await new Promise<void>((resolve) => {
        if ("requestIdleCallback" in window) {
          window.requestIdleCallback(() => resolve(), { timeout: 1500 });
        } else {
          setTimeout(resolve, 200);
        }
      });
      if (disposed) return;
      const [THREE, { GLTFLoader }, { RoomEnvironment }] = await Promise.all([
        import("three"),
        import("three/examples/jsm/loaders/GLTFLoader.js"),
        import("three/examples/jsm/environments/RoomEnvironment.js"),
      ]);
      if (disposed) return;

      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
      renderer.toneMapping = THREE.NeutralToneMapping;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;

      const camera = new THREE.PerspectiveCamera(FOV, FRAME_W / FRAME_H, 1, 30);
      camera.position.z = FRAME_H / 2 / Math.tan((FOV * Math.PI) / 360);

      const hemi = new THREE.HemisphereLight();
      const key = new THREE.DirectionalLight();
      scene.add(hemi, key);

      const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
      if (disposed) {
        renderer.dispose();
        return;
      }
      const logo = new THREE.Group();
      logo.add(gltf.scene);

      type Std = import("three").MeshStandardMaterial;
      let skinMat: Std | null = null;
      let coreMat: Std | null = null;
      gltf.scene.traverse((obj) => {
        const mesh = obj as import("three").Mesh;
        if (!mesh.isMesh) return;
        for (const m of Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material]) {
          if (m.name === "FoamSkin") skinMat = m as Std;
          if (m.name === "FoamCore") coreMat = m as Std;
        }
      });
      const skinMap = (skinMat as Std | null)?.map ?? null;
      let appliedPalette: PaletteName | null = null;
      const applyPalette = (name: PaletteName) => {
        if (name === appliedPalette) return;
        appliedPalette = name;
        const [face, sides] = PALETTES[name] ?? PALETTES[REST_PALETTE];
        const skin = skinMat as Std | null;
        const core = coreMat as Std | null;
        if (skin) {
          skin.map = face === null ? skinMap : null;
          skin.color.set(face === null ? 0xffffff : face);
          skin.needsUpdate = true;
        }
        core?.color.set(sides);
      };
      applyPalette(tune.palette);
      scene.add(logo);

      // ---- lighting, eased between day and night ------------------------
      const rig = { ...RIGS[currentTheme()] };
      const keyColor = new THREE.Color(rig.keyColor);
      const sky = new THREE.Color(rig.sky);
      const ground = new THREE.Color(rig.ground);
      const lightDir = new THREE.Vector2(1, 0);
      let targetTheme = currentTheme();
      let lightSettled = false;

      const aimLight = () => {
        // Direction from the logo to the sun/moon, in screen space.
        const r = canvas.getBoundingClientRect();
        const body = RIGS[targetTheme].body;
        const dx = body.x * window.innerWidth - (r.left + r.width / 2);
        const dy = body.y * window.innerHeight - (r.top + r.height / 2);
        const len = Math.hypot(dx, dy) || 1;
        lightDir.set(dx / len, dy / len);
        lightSettled = false;
      };

      const applyLight = (blend: number) => {
        const to = RIGS[targetTheme];
        rig.key += (to.key - rig.key) * blend;
        rig.hemi += (to.hemi - rig.hemi) * blend;
        rig.env += (to.env - rig.env) * blend;
        keyColor.lerp(new THREE.Color(to.keyColor), blend);
        sky.lerp(new THREE.Color(to.sky), blend);
        ground.lerp(new THREE.Color(to.ground), blend);

        key.color.copy(keyColor);
        key.intensity = rig.key;
        hemi.color.copy(sky);
        hemi.groundColor.copy(ground);
        hemi.intensity = rig.hemi;
        scene.environmentIntensity = rig.env;

        // The body is "in the picture", so keep the light in front of the
        // logo: it rakes across the face from the body's side of the screen.
        const tx = lightDir.x * 4;
        const ty = -lightDir.y * 4;
        key.position.lerp(new THREE.Vector3(tx, ty, 3.4), blend);

        // Soft contact shadow, thrown away from the light.
        const sx = -lightDir.x * 7;
        const sy = -lightDir.y * 4 + 7;
        canvas.style.filter = `drop-shadow(${sx.toFixed(1)}px ${sy.toFixed(
          1,
        )}px 9px ${to.shadow})`;

        lightSettled =
          Math.abs(to.key - rig.key) < 0.004 &&
          Math.abs(to.hemi - rig.hemi) < 0.004;
      };
      aimLight();
      applyLight(1);

      const themeObserver = new MutationObserver(() => {
        targetTheme = currentTheme();
        aimLight();
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });

      // ---- sizing --------------------------------------------------------
      const resize = () => {
        const { width, height } = wrap.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
        renderer.setSize(width, height, false);
        aimLight();
        dirty = true;
      };
      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(wrap);
      window.addEventListener("resize", resize);

      // ---- drag: a damped spring toward wherever the pointer pulls --------
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      );
      const pose = { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0 };
      const target = { yaw: 0, pitch: 0 };
      let dragging = false;
      let pointerId = -1;
      let startX = 0;
      let startY = 0;
      let dirty = true;

      const onDown = (e: PointerEvent) => {
        if (dragging) return;
        dragging = true;
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // Capture is a nicety (keeps the drag alive off-canvas), not required.
        }
        canvas.style.cursor = "grabbing";
        e.preventDefault();
      };
      const onMove = (e: PointerEvent) => {
        if (!dragging) {
          // Hovering mouse (no button): lean toward the cursor. Touch has no
          // hover, so a finger only moves it while dragging.
          if (e.pointerType === "touch") return;
          const r = canvas.getBoundingClientRect();
          const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
          const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
          target.yaw = HOVER_YAW * Math.max(-1, Math.min(1, nx));
          target.pitch = HOVER_PITCH * Math.max(-1, Math.min(1, ny));
          return;
        }
        if (e.pointerId !== pointerId) return;
        const reach = Math.max(120, canvas.clientWidth * 0.7);
        target.yaw = MAX_YAW * Math.tanh((e.clientX - startX) / reach);
        target.pitch = MAX_PITCH * Math.tanh((e.clientY - startY) / reach);
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        dragging = false;
        pointerId = -1;
        target.yaw = 0;
        target.pitch = 0;
        canvas.style.cursor = "grab";
      };
      const onLeave = () => {
        if (dragging) return;
        target.yaw = 0;
        target.pitch = 0;
      };
      canvas.addEventListener("pointerleave", onLeave);
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointercancel", onUp);

      // ---- frame loop ----------------------------------------------------
      let raf = 0;
      let last = performance.now();
      let lastDraw = 0;
      let active = false; // moved on the previous frame
      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        if (
          !active &&
          !dragging &&
          !dirty &&
          now - lastDraw < IDLE_FRAME_INTERVAL - 1
        ) {
          return;
        }
        const dt = Math.min((now - last) / 1000, 1 / 20);
        last = now;

        // Stiff and well damped while held; looser on release so it wobbles.
        const k = dragging ? 240 : 64;
        const c = dragging ? 26 : 6.2;
        pose.vYaw += (-k * (pose.yaw - target.yaw) - c * pose.vYaw) * dt;
        pose.vPitch +=
          (-k * (pose.pitch - target.pitch) - c * pose.vPitch) * dt;
        pose.yaw += pose.vYaw * dt;
        pose.pitch += pose.vPitch * dt;

        const moving =
          dragging ||
          Math.abs(pose.vYaw) + Math.abs(pose.vPitch) > 0.0005 ||
          Math.abs(pose.yaw - target.yaw) +
            Math.abs(pose.pitch - target.pitch) >
            0.0005;
        active = moving || !lightSettled;
        const bobbing = !reducedMotion.matches;
        if (!active && !bobbing && !dirty && !tune.dirty) return;
        tune.dirty = false;
        applyPalette(tune.palette);
        lastDraw = now;

        const t = now / 1000;
        const bobYaw = bobbing ? Math.sin(t * 0.62) * 0.035 : 0;
        const bobPitch = bobbing ? Math.sin(t * 0.47 + 1.3) * 0.025 : 0;
        const bobY = bobbing ? Math.sin(t * 0.8) * 0.035 : 0;

        logo.rotation.y = tune.yaw + pose.yaw + bobYaw;
        logo.rotation.x = tune.pitch + pose.pitch + bobPitch;
        logo.rotation.z = tune.roll - pose.yaw * pose.pitch * 0.5;
        logo.scale.setScalar(tune.zoom);
        // It gives a little under the finger, like something floating.
        logo.position.set(pose.yaw * 0.28, -pose.pitch * 0.24 + bobY, 0);

        if (!lightSettled) applyLight(Math.min(1, dt * 3.2));
        renderer.render(scene, camera);
        dirty = false;
      };

      const onVisibility = () => {
        cancelAnimationFrame(raf);
        if (!document.hidden) {
          last = performance.now();
          raf = requestAnimationFrame(frame);
        }
      };
      document.addEventListener("visibilitychange", onVisibility);

      resize();
      raf = requestAnimationFrame(frame);
      setStatus("ready");

      cleanup = () => {
        cancelAnimationFrame(raf);
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("resize", resize);
        resizeObserver.disconnect();
        themeObserver.disconnect();
        canvas.removeEventListener("pointerleave", onLeave);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp);
        canvas.removeEventListener("pointercancel", onUp);
        scene.traverse((obj) => {
          const mesh = obj as import("three").Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry.dispose();
          const mats = Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material];
          for (const m of mats) {
            const std = m as import("three").MeshStandardMaterial;
            std.map?.dispose();
            std.roughnessMap?.dispose();
            std.dispose();
          }
        });
        skinMap?.dispose();
        envTarget.dispose();
        pmrem.dispose();
        renderer.dispose();
      };
      if (disposed) cleanup();
    })().catch((error) => {
      console.error("Foam logo failed to start:", error);
      if (!disposed) setStatus("failed");
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  if (status === "failed") {
    // No WebGL (or the model failed to load): fall back to the flat wordmark.
    return (
      <div className="pointer-events-auto flex shrink-0 items-center border border-white/15 bg-slate-950/95 p-2 shadow-xl md:p-3">
        <Image
          src="/images/logo-white.svg"
          alt="Jason Makes"
          width={132}
          height={72}
          priority
          className="h-10 w-auto"
        />
      </div>
    );
  }

  return (
    <div
      ref={wrapRef}
      role="img"
      aria-label="Jason Makes"
      className="foam-logo pointer-events-auto shrink-0"
      data-ready={status === "ready"}
    >
      <canvas ref={canvasRef} />
      {process.env.NODE_ENV === "development" && <FoamLogoTuner />}
    </div>
  );
}

// Development only: sliders for dialling in the resting pose. Values are not
// saved; copy them into REST_YAW / REST_PITCH / REST_ROLL / REST_PALETTE above to keep them.
function FoamLogoTuner() {
  const [mounted, setMounted] = useState(false);
  const [palette, setPalette] = useState<PaletteName>(tune.palette);
  const [v, setV] = useState({
    yaw: tune.yaw,
    pitch: tune.pitch,
    roll: tune.roll,
    zoom: tune.zoom,
  });
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const rows = [
    ["yaw", -1.2, 1.2],
    ["pitch", -0.8, 0.8],
    ["roll", -0.5, 0.5],
    ["zoom", 0.5, 1.4],
  ] as const;
  return createPortal(
    <div
      style={{
        position: "fixed",
        left: 12,
        bottom: 64,
        zIndex: 9999,
        padding: "10px 12px",
        borderRadius: 8,
        background: "rgba(10,14,28,0.92)",
        color: "#fff",
        font: "12px/1.4 ui-monospace, monospace",
        width: 270,
      }}
    >
      <div style={{ marginBottom: 6, opacity: 0.7 }}>logo rest pose (dev)</div>
      {rows.map(([key, min, max]) => (
        <label
          key={key}
          style={{ display: "flex", alignItems: "center", gap: 8 }}
        >
          <span style={{ width: 38 }}>{key}</span>
          <input
            type="range"
            min={min}
            max={max}
            step={0.01}
            value={v[key]}
            style={{ flex: 1 }}
            onChange={(e) => {
              const n = Number(e.target.value);
              tune[key] = n;
              tune.dirty = true;
              setV((prev) => ({ ...prev, [key]: n }));
            }}
          />
          <span style={{ width: 40, textAlign: "right" }}>
            {v[key].toFixed(2)}
          </span>
        </label>
      ))}
      <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 38 }}>color</span>
        <select
          value={palette}
          style={{ flex: 1, color: "#000" }}
          onChange={(e) => {
            const name = e.target.value as PaletteName;
            tune.palette = name;
            tune.dirty = true;
            setPalette(name);
          }}
        >
          {Object.keys(PALETTES).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </div>,
    document.body,
  );
}
