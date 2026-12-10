import { describe, expect, it } from "vitest";
import {
  createNoiseGenerators,
  createSeededRandom,
} from "../../src/engine/noise";
import { renderGlitchTentacles } from "../../src/engine/tentacles";
import type { GlitchParams, TentacleGlitchState } from "../../src/engine/types";

/**
 * Golden-output guard for the creature glitch. The renderer is performance
 * sensitive and gets optimised; these hashes pin its exact pixel output so a
 * speed-up can't quietly change how the creature looks. If you change the look
 * on purpose, re-run with PRINT_GLITCH_HASHES=1 and update GOLDEN.
 */

const PARAMS: GlitchParams = {
  burstBase: 0.84,
  burstPeak: 1.2,
  burstThreshold: 0.18,
  displacement: 77,
  chromaticOffset: 80,
  scanLines: 1,
  blockCount: 24,
  alienColors: 0.65,
  edgeFringe: 0.66,
};

const LOGICAL_W = 600;
const LOGICAL_H = 400;
const MASK_W = 300;
const MASK_H = 200;

function makeMask(): Uint8Array {
  // Two soft blobs: gives solid interior, soft edges and empty rows/columns.
  const mask = new Uint8Array(MASK_W * MASK_H);
  for (let y = 0; y < MASK_H; y++) {
    for (let x = 0; x < MASK_W; x++) {
      const a = Math.hypot(x - 90, y - 110) / 70;
      const b = Math.hypot((x - 215) / 1.6, y - 70) / 40;
      const v = Math.max(1 - a * a, 1 - b * b, 0);
      mask[y * MASK_W + x] = Math.round(Math.min(1, v * 1.6) * 255);
    }
  }
  return mask;
}

function makeCtx(dpr: number) {
  const width = Math.round(LOGICAL_W * dpr);
  const height = Math.round(LOGICAL_H * dpr);
  const pixels = new Uint8ClampedArray(width * height * 4);
  const rng = createSeededRandom(99);
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = i % 4 === 3 ? 255 : Math.floor(rng() * 256);
  }
  const ctx = {
    canvas: { width, height },
    getTransform: () => ({ a: dpr }),
    getImageData(x: number, y: number, w: number, h: number) {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let row = 0; row < h; row++) {
        const start = ((y + row) * width + x) * 4;
        data.set(pixels.subarray(start, start + w * 4), row * w * 4);
      }
      return { data, width: w, height: h };
    },
    putImageData(
      img: { data: Uint8ClampedArray; width: number; height: number },
      x: number,
      y: number,
    ) {
      for (let row = 0; row < img.height; row++) {
        const start = row * img.width * 4;
        pixels.set(
          img.data.subarray(start, start + img.width * 4),
          ((y + row) * width + x) * 4,
        );
      }
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, pixels };
}

function hash(data: Uint8ClampedArray): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function run(dpr: number, x: number, time: number, loop?: number): string {
  const { ctx, pixels } = makeCtx(dpr);
  const state: TentacleGlitchState = {
    mask: makeMask(),
    maskWidth: MASK_W,
    maskHeight: MASK_H,
    x,
    y: 120,
    blockSeed: 0,
    lastBlockUpdate: 0,
    params: PARAMS,
  };
  const { noise2D } = createNoiseGenerators(1234);
  renderGlitchTentacles(ctx, state, time, noise2D, loop);
  return hash(pixels);
}

const CASES: [dpr: number, x: number, time: number, loop?: number][] = [
  [1, 250, 0.3],
  [1, 250, 7.77],
  [1, 0, 31.2],
  [1.5, 250, 0.3],
  [1.5, 250, 7.77],
  [1.5, 0, 31.2],
  [1.5, 250, 4.1, 12],
  [1.5, 250, 16.1, 12],
  [2, 250, 7.77],
  [2, 0, 31.2],
  [2, 290, 55.5],
];

const GOLDEN: string[] = [
  "296bff60",
  "b5a58650",
  "38932246",
  "8de78a51",
  "c3770846",
  "fed64c4b",
  "6295636d",
  "6295636d",
  "955efd08",
  "e4417835",
  "c72fd8f5",
];

describe("creature glitch output", () => {
  it("matches the pinned pixel output", () => {
    const actual = CASES.map((c) => run(...c));
    if (process.env.PRINT_GLITCH_HASHES) {
      console.log(JSON.stringify(actual));
    }
    expect(actual).toEqual(GOLDEN);
  });

  it("repeats exactly in loop mode", () => {
    expect(run(1.5, 250, 4.1, 12)).toBe(run(1.5, 250, 16.1, 12));
  });
});
