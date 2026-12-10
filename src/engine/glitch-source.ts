import { compositeDotSky } from "./dot-sky";
import { DotSkyCache, SceneState, SeaPatternCache } from "./types";

/**
 * Night-scene pixels for the creature glitch, without reading the canvas.
 *
 * The glitch corrupts the scene pixels under the creature, so it needs those
 * pixels as an array every frame. Reading them back from the scene canvas is
 * what made Safari crawl: a `willReadFrequently` canvas rasterises the whole
 * scene on the CPU (~70 ms a frame there), and any per-frame readback of the
 * creature's region costs Safari another 35-150 ms on top, whichever canvas
 * mode is used. Chrome hides both costs; Safari does not.
 *
 * Everything under the creature is something we already own: a static
 * backdrop (sky + moon + sea gradient) and the wave tiles of the rows drawn
 * before the glitch. So the backdrop and each tile are read back ONCE, and
 * each frame the region is rebuilt in JS from those arrays, replaying the
 * same tile blits the canvas just did. The scene canvas is never read, which
 * lets it stay GPU-backed.
 *
 * For the rebuilt pixels to line up with what the canvas drew, the night
 * scene draws the backdrop and wave tiles as whole-device-pixel 1:1 blits
 * (see `snapScale` in sea.ts).
 */
export interface GlitchSource {
  /** Sky + moon + sea gradient, at the scene canvas's device-pixel size. */
  backdrop: HTMLCanvasElement;
  width: number;
  height: number;
  /** Tile blits of the current frame, as [row, x, y] triples in device px. */
  blits: number[];
  blitCount: number;
  /** Rebuild a device-pixel region of the scene as drawn so far. */
  read(x: number, y: number, w: number, h: number): ImageData | null;
}

interface TilePixels {
  data: Uint8ClampedArray;
  w: number;
  h: number;
}

interface CachedSource extends GlitchSource {
  sky: DotSkyCache;
  sea: SeaPatternCache;
  scale: number;
}

function readPixels(canvas: HTMLCanvasElement): TilePixels | null {
  const ctx = canvas.getContext("2d");
  if (!ctx || canvas.width === 0 || canvas.height === 0) return null;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { data, w: canvas.width, h: canvas.height };
}

function createGlitchSource(
  sky: DotSkyCache,
  sea: SeaPatternCache,
  cssWidth: number,
  cssHeight: number,
  width: number,
  height: number,
  scale: number,
): CachedSource | null {
  const backdrop = document.createElement("canvas");
  backdrop.width = width;
  backdrop.height = height;
  const bctx = backdrop.getContext("2d");
  if (!bctx) return null;

  // Same draws, in the same order, as the per-frame path in renderer.ts.
  bctx.setTransform(scale, 0, 0, scale, 0, 0);
  compositeDotSky(bctx, sky);
  bctx.drawImage(
    sky.moonCanvas,
    0,
    0,
    sky.moonCanvas.width,
    sky.moonCanvas.height,
    0,
    0,
    sky.dimensions.width,
    sky.horizonY + 2,
  );
  bctx.drawImage(sea.baseCanvas, 0, 0, cssWidth, cssHeight);

  let backdropPixels: Uint8ClampedArray | null = null;
  const tilePixels: (TilePixels | null | undefined)[] = [];
  let out: ImageData | null = null;

  const source: CachedSource = {
    backdrop,
    width,
    height,
    blits: [],
    blitCount: 0,
    sky,
    sea,
    scale,
    read(x, y, w, h) {
      if (x < 0 || y < 0 || x + w > width || y + h > height) return null;
      if (!backdropPixels) {
        backdropPixels = bctx.getImageData(0, 0, width, height).data;
      }
      if (!out || out.width !== w || out.height !== h) {
        out = new ImageData(w, h);
      }
      const dst = out.data;

      const rowBytes = w * 4;
      for (let row = 0; row < h; row++) {
        const from = ((y + row) * width + x) * 4;
        dst.set(backdropPixels.subarray(from, from + rowBytes), row * rowBytes);
      }

      const { blits, blitCount } = source;
      for (let i = 0; i < blitCount; i += 3) {
        const rowIndex = blits[i];
        let tile = tilePixels[rowIndex];
        if (tile === undefined) {
          tile = readPixels(sea.rows[rowIndex].tile);
          tilePixels[rowIndex] = tile;
        }
        if (!tile) continue;

        // Tile rect in region coordinates, clipped to the region.
        const tx = blits[i + 1] - x;
        const ty = blits[i + 2] - y;
        const x0 = Math.max(0, tx);
        const y0 = Math.max(0, ty);
        const x1 = Math.min(w, tx + tile.w);
        const y1 = Math.min(h, ty + tile.h);
        if (x0 >= x1 || y0 >= y1) continue;

        const src = tile.data;
        for (let py = y0; py < y1; py++) {
          let si = ((py - ty) * tile.w + (x0 - tx)) * 4;
          let di = (py * w + x0) * 4;
          for (let px = x0; px < x1; px++, si += 4, di += 4) {
            const a = src[si + 3];
            if (a === 0) continue;
            if (a === 255) {
              dst[di] = src[si];
              dst[di + 1] = src[si + 1];
              dst[di + 2] = src[si + 2];
            } else {
              // Source-over onto an opaque destination.
              const inv = 255 - a;
              dst[di] = (src[si] * a + dst[di] * inv + 127) / 255;
              dst[di + 1] = (src[si + 1] * a + dst[di + 1] * inv + 127) / 255;
              dst[di + 2] = (src[si + 2] * a + dst[di + 2] * inv + 127) / 255;
            }
          }
        }
      }

      return out;
    },
  };

  return source;
}

const sources = new WeakMap<SceneState, CachedSource>();

/**
 * The glitch source for a night scene, rebuilt when its caches or the canvas
 * size change. Null when the scene has no cached sky/sea to build from.
 */
export function getGlitchSource(
  state: SceneState,
  ctx: CanvasRenderingContext2D,
): GlitchSource | null {
  const { dotSkyCache: sky, seaPatternCache: sea, config } = state;
  if (config.skyMode !== "night" || !sky || !sea) return null;
  if (typeof document === "undefined" || typeof ImageData === "undefined") {
    return null;
  }

  const { width, height } = ctx.canvas;
  const scale = ctx.getTransform().a || 1;
  const cached = sources.get(state);
  if (
    cached &&
    cached.sky === sky &&
    cached.sea === sea &&
    cached.width === width &&
    cached.height === height &&
    cached.scale === scale
  ) {
    return cached;
  }

  const source = createGlitchSource(
    sky,
    sea,
    config.dimensions.width,
    config.dimensions.height,
    width,
    height,
    scale,
  );
  if (!source) return null;
  sources.set(state, source);
  return source;
}
