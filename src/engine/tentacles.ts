/**
 * Glitch-art tentacles: the tentacle shape is never drawn directly.
 * Instead, the PNG silhouette is used as an alpha mask that drives
 * per-pixel distortion effects applied to the rendered scene beneath.
 *
 * The read region spans the full canvas width (for bleed tears) and
 * extends above the mask into the sky (for sky static). All coordinates
 * passed to getImageData/putImageData are in physical pixels (scaled by
 * DPR). The mask is stored at logical resolution; helpers map physical
 * pixel coords -> mask coords by dividing by DPR and subtracting offsets.
 *
 * A temporal burst system drives intensity: calm periods punctuated by
 * violent spikes every few seconds. All effect intensities are controlled
 * by GlitchParams on the state object, exposed via the control sidebar.
 */

import { createNoise3D } from "simplex-noise";
import { getCanvas2DContext } from "./canvas";
import { loopAngularFrequency, loopTime } from "./loop";
import { createSeededRandom } from "./noise";
import {
  GlitchParams,
  TentacleGlitchState,
  createDefaultGlitchParams,
} from "./types";

type Noise2D = (x: number, y: number) => number;

// ---------------------------------------------------------------------------
// Image loading
// ---------------------------------------------------------------------------

export function loadTentaclesImage(
  src = "/images/tentacles.png",
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Minimum on-screen width (logical px) for the sea creature. It never renders
 *  smaller than this at any viewport; it only grows on very large desktops
 *  where 63% of the viewport already exceeds it. Keeps the creature dominant on
 *  phones and consistent across breakpoints (no size dip at the 640px line). */
export const MIN_CREATURE_WIDTH = 843;

export function getTentaclesRenderSize(
  canvasWidth: number,
  canvasHeight: number,
): { width: number; height: number } {
  const targetWidth = Math.max(MIN_CREATURE_WIDTH, canvasWidth * 0.63);
  const aspectRatio = 1024 / 1536;
  const targetHeight = targetWidth * aspectRatio;
  return { width: Math.round(targetWidth), height: Math.round(targetHeight) };
}

function getTentaclePlacement(
  canvasWidth: number,
  canvasHeight: number,
  horizonBaseY: number,
): { width: number; height: number; x: number; y: number } {
  const size = getTentaclesRenderSize(canvasWidth, canvasHeight);
  // Anchor the right edge ~5% in from the viewport's right. When the creature
  // fits, it's fully visible (the desktop composition); when it's wider than
  // the viewport (phones, where it's oversized), the right side bleeds off
  // while the left edge stays pinned on-screen via max(0, …). Keeping x >= 0
  // keeps the glitch renderer's `maskPx = max(0, x*dpr)` clamp aligned.
  const x = Math.max(0, canvasWidth - size.width - canvasWidth * 0.05);

  const seaHeight = canvasHeight - horizonBaseY;
  const ROW_COUNT = 12;
  let totalRaw = 0;
  const cumulative: number[] = [];
  for (let i = 0; i < ROW_COUNT; i++) {
    const t = i / Math.max(ROW_COUNT - 1, 1);
    const s = 0.4 + t * t * t * 3.6;
    cumulative.push(totalRaw);
    totalRaw += s;
  }
  const spacingScale = (seaHeight * 1.05) / totalRaw;
  const row7Y = horizonBaseY + cumulative[7] * spacingScale;
  const y = row7Y - size.height * 0.7;

  return {
    width: size.width,
    height: size.height,
    x: Math.round(x),
    y: Math.round(y),
  };
}

// ---------------------------------------------------------------------------
// Mask extraction
// ---------------------------------------------------------------------------

export function createTentacleMask(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
): Uint8Array {
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = getCanvas2DContext(canvas);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const src = imageData.data;
  const mask = new Uint8Array(targetWidth * targetHeight);

  for (let i = 0; i < mask.length; i++) {
    const r = src[i * 4];
    const g = src[i * 4 + 1];
    const b = src[i * 4 + 2];
    const a = src[i * 4 + 3];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const darkness = (1 - lum / 255) * (a / 255);
    mask[i] = Math.round(darkness * 255);
  }

  return mask;
}

export function createGlitchState(
  img: HTMLImageElement,
  canvasWidth: number,
  canvasHeight: number,
  horizonBaseY: number,
): TentacleGlitchState {
  const placement = getTentaclePlacement(
    canvasWidth,
    canvasHeight,
    horizonBaseY,
  );
  const mask = createTentacleMask(img, placement.width, placement.height);

  return {
    mask,
    maskWidth: placement.width,
    maskHeight: placement.height,
    x: placement.x,
    y: placement.y,
    blockSeed: 0,
    lastBlockUpdate: 0,
    params: createDefaultGlitchParams(),
  };
}

// ---------------------------------------------------------------------------
// Temporal burst system
// ---------------------------------------------------------------------------

// Loop mode needs noise that repeats exactly every `loop` seconds. Sampling
// along a straight line never repeats, so instead walk a circle whose
// circumference equals the distance the straight line would have covered:
// same rate of change, but it returns to its start.
function timeNoise(
  noise2D: Noise2D,
  channel: number,
  rate: number,
  time: number,
  loop: number | undefined,
): number {
  if (!loop) return noise2D(channel, time * rate);
  const radius = (rate * loop) / (Math.PI * 2);
  const angle = (time / loop) * Math.PI * 2;
  return noise2D(
    channel + radius * Math.cos(angle),
    channel * 7 + radius * Math.sin(angle),
  );
}

let loopNoise3D: ReturnType<typeof createNoise3D> | null = null;

/** Per-row noise: (row, time). Looping needs a third dimension for the circle. */
function rowTimeNoise(
  noise2D: Noise2D,
  row: number,
  rate: number,
  time: number,
  loop: number | undefined,
): number {
  if (!loop) return noise2D(row, time * rate);
  if (!loopNoise3D) loopNoise3D = createNoise3D(createSeededRandom(7331));
  const radius = (rate * loop) / (Math.PI * 2);
  const angle = (time / loop) * Math.PI * 2;
  return loopNoise3D(
    row,
    radius * Math.cos(angle) + rate * 10,
    radius * Math.sin(angle),
  );
}

export function computeBurstIntensity(
  time: number,
  noise2D: Noise2D,
  p: GlitchParams,
  loop?: number,
): number {
  const n1 = timeNoise(noise2D, 42.0, 0.3, time, loop);
  const n2 = timeNoise(noise2D, 99.0, 1.5, time, loop);
  const peak = Math.max(p.burstPeak, p.burstBase);

  if (n1 < p.burstThreshold) return p.burstBase;

  const burstStrength = Math.min(
    1,
    (n1 - p.burstThreshold) / (1 - p.burstThreshold),
  );
  const flicker = 0.7 + 0.3 * Math.abs(n2);
  return (
    p.burstBase + (peak - p.burstBase) * burstStrength * burstStrength * flicker
  );
}

// ---------------------------------------------------------------------------
// Device-pixel mask
// ---------------------------------------------------------------------------

/**
 * The silhouette mask is stored at logical resolution, but every effect works
 * on device pixels. Rather than map each pixel back to the mask in every pass
 * (a divide and a floor, six passes a frame), the mask is expanded to device
 * pixels once, along with the span of each row the creature actually covers,
 * so the passes only visit pixels that can be affected.
 *
 * Coordinates here are relative to the mask's top-left device pixel.
 */
interface PhysMask {
  dpr: number;
  w: number;
  h: number;
  data: Uint8Array;
  /** First / last covered column per row; rowMin is -1 for an empty row. */
  rowMin: Int32Array;
  rowMax: Int32Array;
  /** Strongest mask value anywhere on the row. */
  rowPeak: Uint8Array;
}

const physMaskCache = new WeakMap<Uint8Array, PhysMask>();

function getPhysMask(
  mask: Uint8Array,
  mw: number,
  mh: number,
  dpr: number,
): PhysMask {
  const cached = physMaskCache.get(mask);
  if (cached && cached.dpr === dpr) return cached;

  const w = Math.ceil(mw * dpr);
  const h = Math.ceil(mh * dpr);
  const data = new Uint8Array(w * h);
  const rowMin = new Int32Array(h).fill(-1);
  const rowMax = new Int32Array(h).fill(-1);
  const rowPeak = new Uint8Array(h);

  const colToLogical = new Int32Array(w);
  for (let x = 0; x < w; x++) colToLogical[x] = Math.floor(x / dpr);

  for (let y = 0; y < h; y++) {
    const ly = Math.floor(y / dpr);
    if (ly >= mh) continue;
    const src = ly * mw;
    const dst = y * w;
    let peak = 0;
    for (let mx = 0; mx < mw; mx++) {
      const v = mask[src + mx];
      if (v > peak) peak = v;
    }
    rowPeak[y] = peak;
    for (let x = 0; x < w; x++) {
      const lx = colToLogical[x];
      if (lx >= mw) break;
      const v = mask[src + lx];
      if (v === 0) continue;
      data[dst + x] = v;
      if (rowMin[y] < 0) rowMin[y] = x;
      rowMax[y] = x;
    }
  }

  const built = { dpr, w, h, data, rowMin, rowMax, rowPeak };
  physMaskCache.set(mask, built);
  return built;
}

/** Mask value (0-255) at a read-buffer pixel; 0 outside the mask. */
function maskByteAt(
  pm: PhysMask,
  px: number,
  py: number,
  offX: number,
  offY: number,
): number {
  const rx = px - offX;
  const ry = py - offY;
  if (rx < 0 || rx >= pm.w || ry < 0 || ry >= pm.h) return 0;
  return pm.data[ry * pm.w + rx];
}

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

const BLOCK_UPDATE_INTERVAL = 0.25;

/** The glitch advances in steps at this rate, independent of how often the
 *  scene is drawn, so the waves can run smoothly while the creature keeps its
 *  choppier, stop-motion feel. */
export const GLITCH_FPS = 20;

function hashInt(input: number): number {
  let value = input ^ 61 ^ (input >>> 16);
  value += value << 3;
  value ^= value >>> 4;
  value *= 0x27d4eb2d;
  value ^= value >>> 15;
  return value >>> 0;
}

const ALIEN_COLORS: [number, number, number][] = [
  [255, 20, 147], // hot pink
  [0, 255, 255], // electric cyan
  [57, 255, 20], // neon green
  [255, 0, 255], // magenta
];

// Reusable scratch buffers for passes that need the pixels as they were before
// the pass started mutating them. Grown on demand and reused across frames to
// avoid per-frame allocation / GC churn.
let scratchBuf: Uint8ClampedArray = new Uint8ClampedArray(0);
let rowScratch: Uint8ClampedArray = new Uint8ClampedArray(0);

function getScratch(length: number): Uint8ClampedArray {
  if (scratchBuf.length < length) scratchBuf = new Uint8ClampedArray(length);
  return scratchBuf;
}

function snapshot(data: Uint8ClampedArray): Uint8ClampedArray {
  const copy = getScratch(data.length);
  copy.set(data);
  return copy;
}

// ---------------------------------------------------------------------------
// Effect: Horizontal scanline displacement (mask-contained)
// ---------------------------------------------------------------------------

function applyHorizontalDisplacement(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  pm: PhysMask,
  dpr: number,
  offX: number,
  offY: number,
  time: number,
  noise2D: Noise2D,
  burst: number,
  maxShift: number,
  loop: number | undefined,
) {
  const MAX_SHIFT = Math.round(maxShift * dpr * burst);
  if (MAX_SHIFT === 0) return;
  if (rowScratch.length < w * 4) rowScratch = new Uint8ClampedArray(w * 4);
  const rowBuf = rowScratch;
  const mask = pm.data;

  for (let y = 0; y < h; y++) {
    const ry = y - offY;
    if (ry < 0 || ry >= pm.h) continue;
    const rowMax = pm.rowPeak[ry];
    if (rowMax < 10) continue;

    const intensity = rowMax / 255;
    const logicalY = y / dpr;
    const noiseVal = rowTimeNoise(noise2D, logicalY * 0.04, 1.8, time, loop);
    const localBurst =
      Math.abs(rowTimeNoise(noise2D, logicalY * 0.15, 3.5, time, loop)) > 0.6
        ? 3.0
        : 1.0;
    const shift = Math.round(noiseVal * MAX_SHIFT * intensity * localBurst);
    if (shift === 0) continue;

    const xs = Math.max(0, pm.rowMin[ry] + offX);
    const xe = Math.min(w - 1, pm.rowMax[ry] + offX);
    if (xe < xs) continue;

    // Only the stretch of the row the shifted pixels can come from.
    const reach = Math.abs(shift);
    const copyFrom = Math.max(0, xs - reach);
    const copyTo = Math.min(w - 1, xe + reach);
    const rowStart = y * w * 4;
    rowBuf.set(
      data.subarray(rowStart + copyFrom * 4, rowStart + (copyTo + 1) * 4),
      copyFrom * 4,
    );

    const maskBase = ry * pm.w - offX;
    for (let x = xs; x <= xe; x++) {
      const mv = mask[maskBase + x] / 255;
      if (mv < 0.04) continue;

      const sx = x - Math.round(shift * mv);
      if (sx < 0 || sx >= w) continue;

      const di = rowStart + x * 4;
      const si = sx * 4;
      data[di] = rowBuf[si];
      data[di + 1] = rowBuf[si + 1];
      data[di + 2] = rowBuf[si + 2];
    }
  }
}

// ---------------------------------------------------------------------------
// Effect: Chromatic aberration (mask-contained)
// ---------------------------------------------------------------------------

function applyChannelSeparation(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  pm: PhysMask,
  dpr: number,
  offX: number,
  offY: number,
  time: number,
  burst: number,
  maxOffset: number,
  loop: number | undefined,
) {
  const MAX_OFFSET = Math.round(maxOffset * dpr * burst);
  if (MAX_OFFSET === 0) return;
  const pulse = 0.6 + 0.4 * Math.sin(time * loopAngularFrequency(2.2, loop));
  const rOff = Math.round(-MAX_OFFSET * pulse);
  const bOff = Math.round(MAX_OFFSET * pulse);

  const copy = getScratch(data.length);
  const mask = pm.data;

  for (let y = 0; y < h; y++) {
    const ry = y - offY;
    if (ry < 0 || ry >= pm.h || pm.rowMin[ry] < 0) continue;
    const xs = Math.max(0, pm.rowMin[ry] + offX);
    const xe = Math.min(w - 1, pm.rowMax[ry] + offX);
    if (xe < xs) continue;

    // Snapshot just the stretch of this row the offsets can reach.
    const rowStart = y * w * 4;
    const copyFrom = Math.max(0, xs - MAX_OFFSET);
    const copyTo = Math.min(w - 1, xe + MAX_OFFSET);
    copy.set(
      data.subarray(rowStart + copyFrom * 4, rowStart + (copyTo + 1) * 4),
      rowStart + copyFrom * 4,
    );

    const maskBase = ry * pm.w - offX;
    for (let x = xs; x <= xe; x++) {
      const mv = mask[maskBase + x] / 255;
      if (mv < 0.08) continue;

      const di = rowStart + x * 4;
      const rx = Math.max(0, Math.min(w - 1, x + Math.round(rOff * mv)));
      data[di] = copy[rowStart + rx * 4];

      const bx = Math.max(0, Math.min(w - 1, x + Math.round(bOff * mv)));
      data[di + 2] = copy[rowStart + bx * 4 + 2];
    }
  }
}

// ---------------------------------------------------------------------------
// Effect: Alien color injection (mask-contained)
// ---------------------------------------------------------------------------

function applyAlienColors(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  pm: PhysMask,
  offX: number,
  offY: number,
  time: number,
  burst: number,
  density: number,
) {
  if (density <= 0) return;
  const scale = density * 2;
  const baseProbability =
    (0.03 + 0.17 * Math.max(0, (burst - 0.3) / 0.7)) * scale;
  const minMask = burst > 0.6 ? 0.15 : 0.3;
  const quantizedTime = Math.floor(time * 4);
  const mask = pm.data;

  for (let y = 0; y < h; y++) {
    const ry = y - offY;
    if (ry < 0 || ry >= pm.h || pm.rowMin[ry] < 0) continue;
    const xs = Math.max(0, pm.rowMin[ry] + offX);
    const xe = Math.min(w - 1, pm.rowMax[ry] + offX);
    const maskBase = ry * pm.w - offX;

    for (let x = xs; x <= xe; x++) {
      const mv = mask[maskBase + x] / 255;
      if (mv < minMask) continue;

      const hash = hashInt(x * 17 + y * 1013 + quantizedTime * 7919);
      if ((hash % 1000) / 1000 > baseProbability * mv) continue;

      const colorIdx = hash % ALIEN_COLORS.length;
      const [cr, cg, cb] = ALIEN_COLORS[colorIdx];
      const blend = Math.min(1, mv * (0.5 + 0.5 * burst));

      const di = (y * w + x) * 4;
      data[di] = Math.round(data[di] * (1 - blend) + cr * blend);
      data[di + 1] = Math.round(data[di + 1] * (1 - blend) + cg * blend);
      data[di + 2] = Math.round(data[di + 2] * (1 - blend) + cb * blend);
    }
  }
}

// ---------------------------------------------------------------------------
// Effect: CRT scan lines (mask-contained)
// ---------------------------------------------------------------------------

function applyScanLines(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  pm: PhysMask,
  dpr: number,
  offX: number,
  offY: number,
  time: number,
  burst: number,
  intensity: number,
) {
  if (intensity <= 0) return;
  const SCAN_PERIOD = Math.max(2, Math.round(3 * dpr));
  const drift = Math.floor(time * 40) % SCAN_PERIOD;
  const darkFactor = intensity * burst;
  const brightFactor = intensity * 0.54 * burst;
  const mask = pm.data;

  for (let y = 0; y < h; y++) {
    const scanPhase = (y + drift) % SCAN_PERIOD;
    const isDark = scanPhase === 0;
    const isBright = scanPhase === 1;
    if (!isDark && !isBright) continue;

    const ry = y - offY;
    if (ry < 0 || ry >= pm.h || pm.rowMin[ry] < 0) continue;
    const xs = Math.max(0, pm.rowMin[ry] + offX);
    const xe = Math.min(w - 1, pm.rowMax[ry] + offX);
    const maskBase = ry * pm.w - offX;

    for (let x = xs; x <= xe; x++) {
      const mv = mask[maskBase + x] / 255;
      if (mv < 0.05) continue;

      const di = (y * w + x) * 4;
      const factor = isDark ? 1 - darkFactor * mv : 1 + brightFactor * mv;
      data[di] = Math.min(255, Math.round(data[di] * factor));
      data[di + 1] = Math.min(255, Math.round(data[di + 1] * factor));
      data[di + 2] = Math.min(255, Math.round(data[di + 2] * factor));
    }
  }
}

// ---------------------------------------------------------------------------
// Effect: Block corruption (mask-contained)
// ---------------------------------------------------------------------------

function applyBlockCorruption(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  pm: PhysMask,
  dpr: number,
  offX: number,
  offY: number,
  blockSeed: number,
  burst: number,
  maxBlocks: number,
) {
  const BLOCK_COUNT = Math.round(maxBlocks * burst);
  if (BLOCK_COUNT === 0) return;
  // Taken lazily: most frames have blocks, but not every block lands on the
  // creature, and the full-buffer copy is the expensive part.
  let copy: Uint8ClampedArray | null = null;

  for (let i = 0; i < BLOCK_COUNT; i++) {
    const seed = blockSeed * 31 + i * 7919;
    const h0 = hashInt(seed);
    const h1 = hashInt(seed + 1);
    const h2 = hashInt(seed + 2);
    const h3 = hashInt(seed + 3);

    const bw = Math.round((25 + (h0 % 120)) * dpr);
    const bh = Math.round((3 + (h1 % 16)) * dpr);
    const bx = h2 % Math.max(1, w - bw);
    const by = h3 % Math.max(1, h - bh);

    const centerMv = maskByteAt(pm, bx + (bw >> 1), by + (bh >> 1), offX, offY);
    if (centerMv < 30) continue;
    if (!copy) copy = snapshot(data);

    const effect = h0 % 3;
    const displaceX = Math.round(((h1 % 60) - 30) * dpr);
    const displaceY = Math.round(((h2 % 30) - 15) * dpr);

    for (let dy = 0; dy < bh && by + dy < h; dy++) {
      for (let dx = 0; dx < bw && bx + dx < w; dx++) {
        const px = bx + dx;
        const py = by + dy;
        const mv = maskByteAt(pm, px, py, offX, offY) / 255;
        if (mv < 0.1) continue;

        const di = (py * w + px) * 4;

        if (effect === 0) {
          const sx = Math.max(0, Math.min(w - 1, px + displaceX));
          const sy = Math.max(0, Math.min(h - 1, py + displaceY));
          const si = (sy * w + sx) * 4;
          data[di] = copy[si];
          data[di + 1] = copy[si + 1];
          data[di + 2] = copy[si + 2];
        } else if (effect === 1) {
          data[di] = Math.round(data[di] + (255 - 2 * data[di]) * mv);
          data[di + 1] = Math.round(
            data[di + 1] + (255 - 2 * data[di + 1]) * mv,
          );
          data[di + 2] = Math.round(
            data[di + 2] + (255 - 2 * data[di + 2]) * mv,
          );
        } else {
          const farX = Math.max(0, Math.min(w - 1, px + displaceX * 5));
          const farY = Math.max(0, Math.min(h - 1, py + displaceY * 3));
          const si = (farY * w + farX) * 4;
          data[di] = Math.round(data[di] * (1 - mv) + copy[si] * mv);
          data[di + 1] = Math.round(
            data[di + 1] * (1 - mv) + copy[si + 1] * mv,
          );
          data[di + 2] = Math.round(
            data[di + 2] * (1 - mv) + copy[si + 2] * mv,
          );
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Effect: Edge fringe (mask-contained)
// ---------------------------------------------------------------------------

function applyEdgeFringe(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  pm: PhysMask,
  offX: number,
  offY: number,
  time: number,
  burst: number,
  intensity: number,
) {
  if (intensity <= 0) return;
  const step = Math.floor(time * GLITCH_FPS);
  const EDGE_LO = 10;
  const EDGE_HI = 95;
  const darken = Math.round(100 * burst * intensity * 2);
  const mask = pm.data;

  for (let y = 1; y < h - 1; y++) {
    const ry = y - offY;
    if (ry < 0 || ry >= pm.h || pm.rowMin[ry] < 0) continue;
    const xs = Math.max(1, pm.rowMin[ry] + offX);
    const xe = Math.min(w - 2, pm.rowMax[ry] + offX);
    const maskBase = ry * pm.w - offX;

    for (let x = xs; x <= xe; x++) {
      const v = mask[maskBase + x];
      if (v < EDGE_LO || v > EDGE_HI) continue;

      const vl = maskByteAt(pm, x - 1, y, offX, offY);
      const vr = maskByteAt(pm, x + 1, y, offX, offY);
      const vu = maskByteAt(pm, x, y - 1, offX, offY);
      const vd = maskByteAt(pm, x, y + 1, offX, offY);
      const gradient = Math.abs(vr - vl) + Math.abs(vd - vu);
      if (gradient < 12) continue;

      const di = (y * w + x) * 4;
      const flicker = (x + y + step) % 3 === 0 ? 1 : 0;
      if (flicker) {
        const boost = 180 + ((x * 7 + y * 13) % 75);
        data[di] = Math.min(255, boost);
        data[di + 1] = Math.min(255, boost - 40);
        data[di + 2] = Math.min(255, boost + 20);
      } else {
        data[di] = Math.max(0, data[di] - darken);
        data[di + 1] = Math.max(0, data[di + 1] - darken);
        data[di + 2] = Math.max(0, data[di + 2] - darken);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Main glitch render pass
// ---------------------------------------------------------------------------

/** Supplies scene pixels for a device-pixel region without a canvas read. */
export interface RegionSource {
  read(x: number, y: number, w: number, h: number): ImageData | null;
}

export function renderGlitchTentacles(
  ctx: CanvasRenderingContext2D,
  state: TentacleGlitchState,
  rawTime: number,
  noise2D: Noise2D,
  loop?: number,
  source?: RegionSource | null,
): void {
  const { mask, maskWidth, maskHeight, x, y, params: p } = state;
  // In loop mode all the stepped counters below (floor(time * n)) wrap cleanly
  // as long as the loop is a whole number of seconds divisible by 3, 4, 5 and 6
  // (the possible scan-line periods), e.g. 12s.
  // The small offset keeps the floor() counters off exact step boundaries.
  const time =
    Math.floor(loopTime(rawTime, loop) * GLITCH_FPS + 1e-6) / GLITCH_FPS + 1e-4;
  const dpr = ctx.getTransform().a || 1;
  const physCanvasW = ctx.canvas.width;
  const physCanvasH = ctx.canvas.height;

  const maskPx = Math.max(0, Math.round(x * dpr));
  const maskPy = Math.max(0, Math.round(y * dpr));
  const maskPw = Math.min(Math.round(maskWidth * dpr), physCanvasW - maskPx);
  const maskPh = Math.min(Math.round(maskHeight * dpr), physCanvasH - maskPy);
  if (maskPw <= 0 || maskPh <= 0) return;

  const burst = computeBurstIntensity(time, noise2D, p, loop);

  // The read region is the creature's bounding box plus a margin for the
  // displacement passes. No full-width or sky-extension reads — the glitch
  // stays confined to the creature's own footprint.
  const margin = Math.ceil(
    Math.max(p.displacement, p.chromaticOffset, 24) *
      dpr *
      Math.max(0.25, burst),
  );
  const readX = Math.max(0, maskPx - margin);
  const readRight = Math.min(physCanvasW, maskPx + maskPw + margin);
  const readY = maskPy;
  const readW = readRight - readX;
  const readH = Math.min(maskPh, physCanvasH - readY);
  if (readW <= 0 || readH <= 0) return;

  const offX = maskPx - readX;
  const offY = 0;

  if (loop) {
    state.blockSeed = Math.floor(time * 4);
  } else if (time - state.lastBlockUpdate > BLOCK_UPDATE_INTERVAL) {
    state.blockSeed = Math.floor(time * 4);
    state.lastBlockUpdate = time;
  }

  const pm = getPhysMask(mask, maskWidth, maskHeight, dpr);
  // Prefer pixels rebuilt off-canvas: reading the scene canvas every frame
  // is very slow in Safari (see glitch-source.ts).
  const imageData =
    source?.read(readX, readY, readW, readH) ??
    ctx.getImageData(readX, readY, readW, readH);
  const data = imageData.data;

  applyHorizontalDisplacement(
    data,
    readW,
    readH,
    pm,
    dpr,
    offX,
    offY,
    time,
    noise2D,
    burst,
    p.displacement,
    loop,
  );
  applyChannelSeparation(
    data,
    readW,
    readH,
    pm,
    dpr,
    offX,
    offY,
    time,
    burst,
    p.chromaticOffset,
    loop,
  );
  applyAlienColors(
    data,
    readW,
    readH,
    pm,
    offX,
    offY,
    time,
    burst,
    p.alienColors,
  );
  applyScanLines(
    data,
    readW,
    readH,
    pm,
    dpr,
    offX,
    offY,
    time,
    burst,
    p.scanLines,
  );
  applyBlockCorruption(
    data,
    readW,
    readH,
    pm,
    dpr,
    offX,
    offY,
    state.blockSeed,
    burst,
    p.blockCount,
  );
  applyEdgeFringe(
    data,
    readW,
    readH,
    pm,
    offX,
    offY,
    time,
    burst,
    p.edgeFringe,
  );

  ctx.putImageData(imageData, readX, readY);
}
