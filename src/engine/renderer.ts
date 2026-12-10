import { compositeDotSky, drawNoisyRingSun } from "./dot-sky";
import { getGlitchSource } from "./glitch-source";
import { createNoiseGenerators } from "./noise";
import { InterRowCallback, renderSea } from "./sea";
import { renderSky } from "./sky";
import { getSunRotationAngle, renderSunOverlays } from "./sun-overlay";
import { renderGlitchTentacles } from "./tentacles";
import { SceneState } from "./types";

/**
 * Main renderer - draws the complete scene to a canvas context
 */
export function renderScene(ctx: CanvasRenderingContext2D, state: SceneState) {
  const { config, horizonPoints, time } = state;
  const { dimensions, palette } = config;
  const { width, height } = dimensions;

  const noise2D =
    state.noiseCache?.noise2D ?? createNoiseGenerators(config.seed).noise2D;

  ctx.clearRect(0, 0, width, height);

  const horizonBaseY = config.horizonRatio * height;
  const skyMode = config.skyMode;

  // Night: sky, moon and sea gradient are static, so they are one pre-merged
  // backdrop drawn as a 1:1 blit, and the glitch rebuilds its pixels from
  // that backdrop instead of reading the canvas (see glitch-source.ts).
  const glitchSource = getGlitchSource(state, ctx);
  const scale = ctx.getTransform().a || 1;

  // Layer 1: Sky background
  if (glitchSource) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(glitchSource.backdrop, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  } else if (state.dotSkyCache) {
    compositeDotSky(ctx, state.dotSkyCache);

    if (skyMode !== "day") {
      const { moonCanvas } = state.dotSkyCache;
      ctx.drawImage(
        moonCanvas,
        0,
        0,
        moonCanvas.width,
        moonCanvas.height,
        0,
        0,
        state.dotSkyCache.dimensions.width,
        state.dotSkyCache.horizonY + 2,
      );
    }

    if (skyMode !== "night") {
      const rotationAngle = state.sunOverlayConfig
        ? getSunRotationAngle(state.sunOverlayConfig, time)
        : 0;

      if (rotationAngle !== 0) {
        const ringGen = createNoiseGenerators(state.dotSkyCache.seed + 8000);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, horizonBaseY + 2);
        ctx.clip();
        drawNoisyRingSun(
          ctx,
          state.dotSkyCache.sunFormation,
          horizonBaseY,
          ringGen.noise2D,
          ringGen.rng,
          rotationAngle,
        );
        ctx.restore();
      } else {
        const { sunCanvas } = state.dotSkyCache;
        ctx.drawImage(
          sunCanvas,
          0,
          0,
          sunCanvas.width,
          sunCanvas.height,
          0,
          0,
          state.dotSkyCache.dimensions.width,
          state.dotSkyCache.horizonY + 2,
        );
      }
    }
  } else {
    renderSky(ctx, dimensions, horizonBaseY + 15, palette);
  }

  // Layer 1.5: Sun animation overlays (day and dusk only)
  if (skyMode !== "night" && state.sunOverlayConfig) {
    renderSunOverlays(ctx, state.sunOverlayConfig, time, width);
  }

  // Build glitch inter-row callback: fires after row 7 so foreground
  // wave rows (8-11) paint on top, restoring depth layering.
  const GLITCH_AFTER_ROW = 7;
  let interRowCallback: InterRowCallback | undefined;

  if (config.skyMode === "night" && state.tentacleGlitch) {
    const glitchState = state.tentacleGlitch;
    interRowCallback = (drawCtx, rowIndex) => {
      if (rowIndex !== GLITCH_AFTER_ROW) return;
      renderGlitchTentacles(
        drawCtx,
        glitchState,
        time,
        noise2D,
        config.loopDuration,
        glitchSource,
      );
    };
  }

  // Layer 2: Sea (base fill + seigaiha wave pattern)
  renderSea(
    ctx,
    dimensions,
    horizonBaseY,
    horizonPoints,
    time,
    noise2D,
    palette,
    config.waveScale,
    interRowCallback,
    state.seaPatternCache,
    config.loopDuration,
    glitchSource
      ? {
          snapScale: scale,
          skipBase: true,
          recorder: glitchSource,
          recordThroughRow: GLITCH_AFTER_ROW,
        }
      : undefined,
  );

  // Subtle paper texture overlay
  if (state.paperTextureCache) {
    ctx.drawImage(state.paperTextureCache, 0, 0);
  }

  // Vignette
  if (state.vignetteCache) {
    ctx.drawImage(state.vignetteCache, 0, 0);
  }
}
