import { getCanvas2DContext } from "./canvas";
import { DOT_EARTH_TONES } from "./dot-palette";
import { createNoiseGenerators } from "./noise";
import { createOffscreenCanvas } from "./offscreen";
import {
  getDaySunCenterX,
  getNightMoonCenterX,
  isMobileWidth,
} from "./responsive";
import {
  Dimensions,
  DotCircleFormation,
  DotSkyCache,
  DotSkyConfig,
  MoonCrescentConfig,
  SceneLook,
  SkyMode,
} from "./types";

type Noise2D = (x: number, y: number) => number;
type RNG = () => number;

// ─── Sky mode helpers ────────────────────────────────────────────

/** Night and dusk base fill; the day fill comes from the look. */
const DARK_SKY_FILL = "#101018";

/** Everything about the day sky and sun that differs between looks. */
interface SkyStyle {
  /** Day sky base fill under the dot field. */
  dayFill: string;
  /** Day sky dot colors. */
  dayBlues: readonly string[];
  /** Day sky dots are this many times the base size (fewer, larger dots). */
  daySkyDotScale: number;
  /** Day sky dot jitter, as a share of ring spacing; lower reads calmer. */
  daySkyDotJitter: number;
  /** How far into sunRingGradient the sun reaches. */
  sunGradientStops: number;
  /** Sun dot diameter at the center ring, in px. */
  sunDotBase: number;
  /** Sun dot growth per ring, in px. */
  sunDotGrowth: number;
  /** Spacing between sun rings, in px. Wider means fewer rings and dots. */
  sunRingSpacing: number;
  /** Gap between sun dots along a ring, as a multiple of dot size. */
  sunDotPitch: number;
  /** Sun center height as a share of the horizon's y (1 = on the horizon). */
  sunHeight: number;
  /** Sun radius as a share of the distance to the farthest sky corner. */
  sunReach: number;
  /** Ring position (0–1) where the sun starts dissolving into the sky. */
  sunFadeStart: number;
  /** Sun dot multiplier on mobile widths, where the sun has fewer rings. */
  mobileSunDotScale: number;
}

const SKY_STYLES: Record<SceneLook, SkyStyle> = {
  // Homepage: a quiet field under the cards. Soft, close blues over a
  // matching base (so the gaps don't sparkle); a small sun low on the
  // horizon that stops at deep orange and fades early.
  calm: {
    dayFill: "#9AC4D5",
    dayBlues: DOT_EARTH_TONES.backgroundBlue,
    daySkyDotScale: 2.2,
    daySkyDotJitter: 0.15,
    sunGradientStops: 13, // through "#C04800"
    sunDotBase: 3.2,
    sunDotGrowth: 0.2,
    sunRingSpacing: 19,
    sunDotPitch: 1.1,
    sunHeight: 0.95,
    sunReach: 0.5,
    sunFadeStart: 0.45,
    mobileSunDotScale: 1.35,
  },
  // The artwork: white sky with bright river-blue dots, and a sun whose
  // rings sweep the whole sky through the full gradient to rust.
  vivid: {
    dayFill: "#FFFFFF",
    dayBlues: DOT_EARTH_TONES.backgroundBlueVivid,
    daySkyDotScale: 1,
    daySkyDotJitter: 0.4,
    sunGradientStops: DOT_EARTH_TONES.sunRingGradient.length,
    sunDotBase: 2.5,
    sunDotGrowth: 0.28,
    sunRingSpacing: 14,
    sunDotPitch: 1.2,
    sunHeight: 0.88,
    sunReach: 1,
    sunFadeStart: 0.78,
    mobileSunDotScale: 2,
  },
};

function getBackgroundColors(
  skyMode: SkyMode,
  style: SkyStyle,
): readonly string[] {
  return skyMode === "day" ? style.dayBlues : DOT_EARTH_TONES.backgroundDusk;
}

// ─── Dot sky config generation ───────────────────────────────────

function createDotSkyConfig(
  dimensions: Dimensions,
  horizonY: number,
  seed: number,
  skyMode: SkyMode,
  style: SkyStyle,
  look: SceneLook,
): DotSkyConfig {
  const { width } = dimensions;

  // Sun center low over the waterline, centred in the homepage window (right of
  // centre beside the content, mid-screen once the page stacks).
  // Large outerRadius ensures concentric arcs sweep the full sky from this anchor point.
  const cx = getDaySunCenterX(width, look);
  // Just above the horizon, so the sun sits low and partly set behind the sea.
  const cy = horizonY * style.sunHeight;
  // A share of the distance to the farthest sky corner: the sun sits in part
  // of the sky and the blue dot field carries the rest.
  const outerRadius = Math.ceil(
    Math.sqrt(Math.max(cx, width - cx) ** 2 + cy ** 2) * style.sunReach,
  );
  const innerRadius = Math.max(14, horizonY * 0.02);
  const ringCount = Math.round(
    (outerRadius - innerRadius) / style.sunRingSpacing,
  );
  const ringSpacing = (outerRadius - innerRadius) / ringCount;

  // On mobile the sun has far fewer rings (the sky is smaller), so its dots
  // stay small; a bump keeps it solid. Ring count/spacing are unchanged.
  const dotScale = isMobileWidth(width) ? style.mobileSunDotScale : 1;

  // Map the sun gradient across ringCount. The calm look stops at deep
  // orange: the rust-to-brown tail made big, dark dots under the cards.
  const gradientLen = style.sunGradientStops;
  const colors: string[] = Array.from({ length: ringCount }, (_, i) => {
    const t = i / Math.max(1, ringCount - 1);
    const idx = Math.min(gradientLen - 1, Math.floor(t * (gradientLen - 1)));
    return DOT_EARTH_TONES.sunRingGradient[idx];
  });

  const sun: DotCircleFormation = {
    center: { x: cx, y: cy },
    ringCount,
    innerRadius,
    ringSpacing,
    dotSize: style.sunDotBase, // base; grows per ring in the draw function
    dotScale,
    dotGrowth: style.sunDotGrowth,
    dotPitch: style.sunDotPitch,
    fadeStart: style.sunFadeStart,
    colors,
  };

  const moon = createMoonCrescentConfig(dimensions, horizonY, skyMode);

  return {
    sun,
    moon,
    backgroundSeed: seed + 7000,
  };
}

// ─── Moon crescent config ────────────────────────────────────────

function createMoonCrescentConfig(
  dimensions: Dimensions,
  horizonY: number,
  skyMode: SkyMode,
): MoonCrescentConfig {
  const { width } = dimensions;

  // Night: prominent crescent behind the creature, inside the homepage window
  // Dusk: upper-left accent (smaller)
  const cx = skyMode === "night" ? getNightMoonCenterX(width) : width * 0.18;
  const cy = skyMode === "night" ? horizonY * 0.72 : horizonY * 0.58;

  // Night: larger crescent to be visually significant against dark sky
  // Dusk: same contained accent
  const moonRadius =
    skyMode === "night"
      ? Math.max(115, horizonY * 0.65)
      : Math.max(60, horizonY * 0.57);

  // Always contained — rings stay within moonRadius
  const outerR = moonRadius;

  // Shadow circle creates crescent shape within moonRadius
  const shadowCenter = {
    x: cx + moonRadius * 0.35,
    y: cy - moonRadius * 0.05,
  };
  const shadowRadius = moonRadius * 0.72;

  // Ring structure from center to outerRadius
  const innerRadius = Math.max(4, moonRadius * 0.03);
  const ringCount = Math.max(8, Math.round(moonRadius / 6));
  const ringSpacing = (outerR - innerRadius) / Math.max(1, ringCount);

  // Map gold gradient evenly across rings
  const gradientLen = DOT_EARTH_TONES.moonGoldGradient.length;
  const colors: string[] = Array.from({ length: ringCount }, (_, i) => {
    const t = i / Math.max(1, ringCount - 1);
    const idx = Math.min(gradientLen - 1, Math.floor(t * (gradientLen - 1)));
    return DOT_EARTH_TONES.moonGoldGradient[idx];
  });

  return {
    center: { x: cx, y: cy },
    moonRadius,
    outerRadius: outerR,
    shadowCenter,
    shadowRadius,
    ringCount,
    ringSpacing,
    dotSize: 2.0,
    colors,
  };
}

// ─── Concentric dot background ──────────────────────────────────
// Rings share the same center as the primary celestial body so the
// whole sky is one unified radial pattern.

function drawBackgroundDotField(
  ctx: CanvasRenderingContext2D,
  dimensions: Dimensions,
  horizonY: number,
  centerX: number,
  centerY: number,
  rng: RNG,
  bgColors: readonly string[],
  blendColors?: readonly string[],
  blendMidX?: number,
  scale = 1,
  jitter = 0.4,
) {
  const { width } = dimensions;

  // scale > 1 gives fewer, larger dots (a calmer field); rings still touch.
  const ringSpacing = 5 * scale; // tight rings — dots in adjacent rings essentially touch
  const dotRadius = 2.75 * scale; // matches original cellSize * 0.55; rings touch at this size

  // Reach the farthest sky corner from the center
  const maxDist = Math.ceil(
    Math.sqrt(
      Math.max(centerX, width - centerX) ** 2 +
        Math.max(centerY, horizonY - centerY) ** 2,
    ),
  );
  const ringCount = Math.ceil(maxDist / ringSpacing);

  // Blend zone width (for dusk horizontal blend)
  const hasBlend = blendColors !== undefined && blendMidX !== undefined;
  const blendHalf = width * 0.15; // ±15% of width around midpoint

  for (let ringIdx = 1; ringIdx <= ringCount; ringIdx++) {
    const baseRadius = ringIdx * ringSpacing;
    const circumference = 2 * Math.PI * baseRadius;
    // Dot pitch matches the ring spacing for uniform density
    const dotCount = Math.max(
      6,
      Math.floor(circumference / (dotRadius * 2 * 1.1)),
    );

    for (let i = 0; i < dotCount; i++) {
      const theta = (i / dotCount) * 2 * Math.PI;

      // Small jitter keeps dots hand-painted rather than mechanically precise
      const radialJitter = (rng() - 0.5) * ringSpacing * jitter;
      const angularJitter =
        (rng() - 0.5) * ((2 * Math.PI) / dotCount) * jitter * 0.75;

      const x =
        centerX + Math.cos(theta + angularJitter) * (baseRadius + radialJitter);
      const y =
        centerY + Math.sin(theta + angularJitter) * (baseRadius + radialJitter);

      if (y < 0 || y > horizonY || x < 0 || x > width) continue;

      // Pick color — blend between two palettes if in dusk mode
      let color: string;
      if (hasBlend && blendColors && blendMidX !== undefined) {
        // Smooth blend: 0 = left (dark/dusk), 1 = right (blue/day)
        const t = Math.max(
          0,
          Math.min(1, (x - (blendMidX - blendHalf)) / (blendHalf * 2)),
        );
        if (rng() < t) {
          color = bgColors[Math.floor(rng() * bgColors.length)];
        } else {
          color = blendColors[Math.floor(rng() * blendColors.length)];
        }
      } else {
        color = bgColors[Math.floor(rng() * bgColors.length)];
      }

      const alpha = 0.88 + rng() * 0.12;
      const r = dotRadius * (0.9 + rng() * 0.2);

      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.globalAlpha = 1;
}

// ─── Noise-displaced concentric ring sun ─────────────────────────

export function drawNoisyRingSun(
  ctx: CanvasRenderingContext2D,
  config: DotCircleFormation,
  horizonY: number,
  noise2D: Noise2D,
  rng: RNG,
  rotationAngle = 0,
) {
  const {
    center,
    ringCount,
    innerRadius,
    ringSpacing,
    colors,
    dotScale = 1,
  } = config;
  const { x: cx, y: cy } = center;

  // Soft center glow — blends into the dot field, no hard edges
  const glowRadius = innerRadius * 6;
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowRadius);
  glow.addColorStop(0, "rgba(255, 255, 240, 0.7)");
  glow.addColorStop(0.4, "rgba(255, 230, 120, 0.35)");
  glow.addColorStop(1, "rgba(255, 180, 30, 0)");
  ctx.fillStyle = glow;
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
  ctx.fill();

  // ── Noise parameters ───────────────────────────────────────────
  // noiseFreq controls how many wobble undulations appear per full rotation.
  // 2.5 → roughly 2–3 organic bulges/dents per ring, matching reference art.
  const noiseFreq = 2.5;

  // Power curve for ring positions: exponent > 1 clusters rings tightly near
  // the center (yellow zone) and fans them out toward the orange/red outer edge.
  const totalSpan = ringCount * ringSpacing;
  const curveExp = 1.8;

  for (let ringIdx = 0; ringIdx < ringCount; ringIdx++) {
    const t = ringIdx / Math.max(1, ringCount - 1);
    const baseRadius = innerRadius + t ** curveExp * totalSpan;

    // Local spacing: derivative of the curve, used for proportional wobble amplitude
    const tPrev = Math.max(0, (ringIdx - 1) / Math.max(1, ringCount - 1));
    const localSpacing = (t ** curveExp - tPrev ** curveExp) * totalSpan;

    const color = colors[Math.min(ringIdx, colors.length - 1)];

    // Dot size grows linearly with ring index; outer rings have larger, bolder
    // dots. dotScale (>1 on mobile) keeps the dots bold on small viewports.
    const dotSize = (config.dotSize + ringIdx * config.dotGrowth) * dotScale;
    const dotRadius = dotSize / 2;

    // Moderate density — background will show through outer rings naturally
    const circumference = 2 * Math.PI * baseRadius;
    const dotCount = Math.max(
      12,
      Math.floor(circumference / (dotSize * config.dotPitch)),
    );

    // Outer rings fade to transparent so warm dots dissolve into the sky.
    // Inner rings: full opacity. Past fadeStart: fade to 0 with a smooth
    // power curve.
    const ringT = ringIdx / Math.max(1, ringCount - 1);
    const { fadeStart } = config;
    const fadeFactor =
      ringT < fadeStart
        ? 1.0
        : (1.0 - (ringT - fadeStart) / (1.0 - fadeStart)) ** 1.5;
    const baseAlpha = 0.99 * fadeFactor;

    for (let i = 0; i < dotCount; i++) {
      // rotationAngle offsets all dots uniformly — the wobble pattern rotates with them
      const theta = rotationAngle + (i / dotCount) * 2 * Math.PI;

      // Sample noise at unit-circle coordinates scaled by noiseFreq.
      // Using the same angular coordinates for every ring creates coherent wobble —
      // adjacent rings bulge in the same direction, looking like one unified form.
      const nx = Math.cos(theta) * noiseFreq;
      const ny = Math.sin(theta) * noiseFreq;

      // Angular wobble: shifts the dot's angle slightly (coherent across rings)
      const angularWobble = noise2D(nx, ny) * 0.06; // ±~3.4°

      // Radial wobble: pushes the dot's radius in or out.
      // +7.3 offset decorrelates from angular wobble using the same noise function.
      const radialWobble = noise2D(nx + 7.3, ny + 7.3) * localSpacing * 0.35;

      const finalAngle = theta + angularWobble;
      const finalRadius = baseRadius + radialWobble;

      const x = cx + Math.cos(finalAngle) * finalRadius;
      const y = cy + Math.sin(finalAngle) * finalRadius;

      // Clip: skip dots outside the sky region
      if (y < 0 || y > horizonY) continue;

      // Per-dot imperfection for hand-painted feel
      const sizeVar = 0.8 + rng() * 0.4;
      const alphaVar = baseAlpha * (0.75 + rng() * 0.5);

      ctx.globalAlpha = Math.min(1, alphaVar);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, dotRadius * sizeVar, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.globalAlpha = 1;
}

// ─── Noise-displaced crescent moon ───────────────────────────────
// Contained dot formation with radiating glow extending outward.

function drawNoisyCrescentMoon(
  ctx: CanvasRenderingContext2D,
  config: MoonCrescentConfig,
  horizonY: number,
  noise2D: Noise2D,
  rng: RNG,
) {
  const {
    center,
    moonRadius,
    shadowCenter,
    shadowRadius,
    ringCount,
    ringSpacing,
    dotSize: baseDotSize,
    colors,
  } = config;
  const { x: cx, y: cy } = center;

  // ── Radiating glow — soft silver/gold light emanating from moon center ──
  // Drawn BEFORE dots so dots sit on top of the glow
  const glowOuterRadius = moonRadius * 5;
  const outerGlow = ctx.createRadialGradient(
    cx,
    cy,
    moonRadius * 0.3,
    cx,
    cy,
    glowOuterRadius,
  );
  outerGlow.addColorStop(0, "rgba(255, 248, 220, 0.25)");
  outerGlow.addColorStop(0.2, "rgba(255, 220, 140, 0.14)");
  outerGlow.addColorStop(0.45, "rgba(220, 180, 60, 0.06)");
  outerGlow.addColorStop(1, "rgba(180, 140, 30, 0)");
  ctx.fillStyle = outerGlow;
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, glowOuterRadius, 0, Math.PI * 2);
  ctx.fill();

  // ── Center glow clipped to crescent shape (warm silver/gold) ──
  const innerGlowR = moonRadius * 0.5;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, innerGlowR, 0, Math.PI * 2);
  ctx.arc(shadowCenter.x, shadowCenter.y, shadowRadius, 0, Math.PI * 2, true);
  ctx.clip();
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, innerGlowR);
  glow.addColorStop(0, "rgba(255, 248, 220, 0.6)");
  glow.addColorStop(0.4, "rgba(255, 220, 140, 0.3)");
  glow.addColorStop(1, "rgba(200, 160, 40, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, innerGlowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // ── Crescent dot rings (always contained within moonRadius) ──
  const noiseFreq = 2.5;
  const innerRadius = Math.max(4, moonRadius * 0.03);
  const totalSpan = ringCount * ringSpacing;
  const curveExp = 1.6;

  // Pre-compute shadow values for distance test
  const shadowCx = shadowCenter.x;
  const shadowCy = shadowCenter.y;
  const shadowR2 = shadowRadius * shadowRadius;
  const moonR2 = moonRadius * moonRadius;

  for (let ringIdx = 0; ringIdx < ringCount; ringIdx++) {
    const t = ringIdx / Math.max(1, ringCount - 1);
    const baseRadius = innerRadius + t ** curveExp * totalSpan;

    const tPrev = Math.max(0, (ringIdx - 1) / Math.max(1, ringCount - 1));
    const localSpacing = (t ** curveExp - tPrev ** curveExp) * totalSpan;

    const color = colors[Math.min(ringIdx, colors.length - 1)];
    const dotSize = baseDotSize + ringIdx * 0.22;
    const dotRadius = dotSize / 2;

    const circumference = 2 * Math.PI * baseRadius;
    const dotCount = Math.max(12, Math.floor(circumference / (dotSize * 1.2)));

    // Outer ring fade
    const ringT = ringIdx / Math.max(1, ringCount - 1);
    const fadeStart = 0.75;
    const fadeFactor =
      ringT < fadeStart
        ? 1.0
        : (1.0 - (ringT - fadeStart) / (1.0 - fadeStart)) ** 1.5;
    const baseAlpha = 0.95 * fadeFactor;

    for (let i = 0; i < dotCount; i++) {
      const theta = (i / dotCount) * 2 * Math.PI;

      const nx = Math.cos(theta) * noiseFreq;
      const ny = Math.sin(theta) * noiseFreq;

      const angularWobble = noise2D(nx, ny) * 0.06;
      const radialWobble = noise2D(nx + 7.3, ny + 7.3) * localSpacing * 0.35;

      const finalAngle = theta + angularWobble;
      const finalRadius = baseRadius + radialWobble;

      const x = cx + Math.cos(finalAngle) * finalRadius;
      const y = cy + Math.sin(finalAngle) * finalRadius;

      // Clip to sky region
      if (y < 0 || y > horizonY) continue;

      // Contained: skip dots outside moon circle
      const dxMoon = x - cx;
      const dyMoon = y - cy;
      if (dxMoon * dxMoon + dyMoon * dyMoon > moonR2) continue;

      // Crescent exclusion — skip dots inside shadow circle
      const dxShadow = x - shadowCx;
      const dyShadow = y - shadowCy;
      if (dxShadow * dxShadow + dyShadow * dyShadow < shadowR2) continue;

      // Per-dot imperfection
      const sizeVar = 0.8 + rng() * 0.4;
      const alphaVar = baseAlpha * (0.75 + rng() * 0.5);

      ctx.globalAlpha = Math.min(1, alphaVar);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, dotRadius * sizeVar, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.globalAlpha = 1;
}

// ─── Public API ──────────────────────────────────────────────────

export interface DotSkyCacheResult {
  cache: DotSkyCache;
  sunFormation: DotCircleFormation;
}

export function createDotSkyCache(
  dimensions: Dimensions,
  horizonY: number,
  seed: number,
  skyMode: SkyMode = "day",
  look: SceneLook = "calm",
): DotSkyCacheResult {
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const canvasHeight = Math.ceil(horizonY + 2);

  const style = SKY_STYLES[look];
  const config = createDotSkyConfig(
    dimensions,
    horizonY,
    seed,
    skyMode,
    style,
    look,
  );

  // Sky background canvas (base fill + dot field)
  const offscreen = createOffscreenCanvas(
    dimensions.width * dpr,
    canvasHeight * dpr,
  );
  const ctx = getCanvas2DContext(offscreen);
  ctx.scale(dpr, dpr);

  // Sun canvas (transparent background, sun rings only — enables independent rotation)
  const sunOffscreen = createOffscreenCanvas(
    dimensions.width * dpr,
    canvasHeight * dpr,
  );
  const sunCtx = getCanvas2DContext(sunOffscreen);
  sunCtx.scale(dpr, dpr);

  // Moon canvas (transparent background, moon dots + glow — separate layer)
  const moonOffscreen = createOffscreenCanvas(
    dimensions.width * dpr,
    canvasHeight * dpr,
  );
  const moonCtx = getCanvas2DContext(moonOffscreen);
  moonCtx.scale(dpr, dpr);

  // Separate noise generators for background dots, sun rings, and moon rings
  const bgGen = createNoiseGenerators(config.backgroundSeed);
  const ringGen = createNoiseGenerators(seed + 8000);
  const moonGen = createNoiseGenerators(seed + 9000);

  // Draw sky background
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, dimensions.width, horizonY + 2);
  ctx.clip();

  if (skyMode === "dusk") {
    // Dusk: horizontal gradient base fill — light (right/sun) to dark (left/moon)
    const grad = ctx.createLinearGradient(0, 0, dimensions.width, 0);
    grad.addColorStop(0, DARK_SKY_FILL); // dark left
    grad.addColorStop(0.5, "#404858"); // mid blend
    grad.addColorStop(1, style.dayFill); // light right
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = skyMode === "day" ? style.dayFill : DARK_SKY_FILL;
  }
  ctx.fillRect(0, 0, dimensions.width, horizonY + 2);

  if (skyMode === "dusk") {
    // Dusk: blended dot field — blue on right, dark on left
    const centerX = dimensions.width * 0.5;
    const centerY = horizonY * 0.5;
    drawBackgroundDotField(
      ctx,
      dimensions,
      horizonY,
      centerX,
      centerY,
      bgGen.rng,
      style.dayBlues,
      DOT_EARTH_TONES.backgroundDusk,
      dimensions.width * 0.5,
    );
  } else {
    // Day / Night: single-palette background centered on primary body
    const bgCenter =
      skyMode === "night" ? config.moon.center : config.sun.center;
    drawBackgroundDotField(
      ctx,
      dimensions,
      horizonY,
      bgCenter.x,
      bgCenter.y,
      bgGen.rng,
      getBackgroundColors(skyMode, style),
      undefined,
      undefined,
      skyMode === "day" ? style.daySkyDotScale : 1,
      skyMode === "day" ? style.daySkyDotJitter : 0.4,
    );
  }

  ctx.restore();

  // Draw sun rings (day and dusk only — stays empty in night mode)
  if (skyMode !== "night") {
    sunCtx.save();
    sunCtx.beginPath();
    sunCtx.rect(0, 0, dimensions.width, horizonY + 2);
    sunCtx.clip();

    drawNoisyRingSun(
      sunCtx,
      config.sun,
      horizonY,
      ringGen.noise2D,
      ringGen.rng,
    );

    sunCtx.restore();
  }

  // Draw moon (night and dusk only — stays empty in day mode)
  if (skyMode !== "day") {
    moonCtx.save();
    moonCtx.beginPath();
    moonCtx.rect(0, 0, dimensions.width, horizonY + 2);
    moonCtx.clip();

    drawNoisyCrescentMoon(
      moonCtx,
      config.moon,
      horizonY,
      moonGen.noise2D,
      moonGen.rng,
    );

    moonCtx.restore();
  }

  return {
    cache: {
      canvas: offscreen,
      sunCanvas: sunOffscreen,
      moonCanvas: moonOffscreen,
      sunFormation: config.sun,
      moonConfig: config.moon,
      dimensions,
      horizonY,
      seed,
      paletteKey: "dot-art",
      skyMode,
    },
    sunFormation: config.sun,
  };
}

export function compositeDotSky(
  ctx: CanvasRenderingContext2D,
  cache: DotSkyCache,
) {
  ctx.drawImage(
    cache.canvas,
    0,
    0,
    cache.canvas.width,
    cache.canvas.height,
    0,
    0,
    cache.dimensions.width,
    cache.horizonY + 2,
  );
}
