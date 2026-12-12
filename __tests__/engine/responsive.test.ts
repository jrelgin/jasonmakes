import { describe, expect, it } from "vitest";

import {
  MOBILE_MAX_WIDTH,
  WINDOW_SIDE_MIN_WIDTH,
  getDaySunCenterX,
  getNightMoonCenterX,
  isMobileWidth,
} from "../../src/engine/responsive";
import {
  MIN_CREATURE_WIDTH,
  getTentaclesRenderSize,
} from "../../src/engine/tentacles";

describe("isMobileWidth", () => {
  it("treats widths below the breakpoint as mobile", () => {
    expect(isMobileWidth(320)).toBe(true);
    expect(isMobileWidth(390)).toBe(true);
    expect(isMobileWidth(MOBILE_MAX_WIDTH - 1)).toBe(true);
  });

  it("treats the breakpoint and above as desktop", () => {
    expect(isMobileWidth(MOBILE_MAX_WIDTH)).toBe(false);
    expect(isMobileWidth(768)).toBe(false);
    expect(isMobileWidth(1280)).toBe(false);
  });
});

describe("getTentaclesRenderSize", () => {
  const canvasHeight = 844;

  it("never renders below the minimum width across breakpoints (issue #87)", () => {
    for (const width of [320, 360, 390, 640, 768, 1280]) {
      expect(getTentaclesRenderSize(width, canvasHeight).width).toBe(
        MIN_CREATURE_WIDTH,
      );
    }
  });

  it("grows past the minimum only on very large viewports", () => {
    const wide = 1920;
    const { width } = getTentaclesRenderSize(wide, canvasHeight);
    expect(width).toBe(Math.round(wide * 0.63));
    expect(width).toBeGreaterThan(MIN_CREATURE_WIDTH);
  });

  it("preserves the source aspect ratio (1024 / 1536)", () => {
    const { width, height } = getTentaclesRenderSize(1920, canvasHeight);
    // Within 1px — width/height are rounded independently from the raw target.
    expect(Math.abs(height - width * (1024 / 1536))).toBeLessThanOrEqual(1);
  });
});

describe("getNightMoonCenterX", () => {
  it("puts the moon just right of the side window's centre on wide screens", () => {
    expect(getNightMoonCenterX(1440)).toBe(1152);
    expect(getNightMoonCenterX(WINDOW_SIDE_MIN_WIDTH)).toBeCloseTo(614.4);
  });

  it("pulls it toward the centred window on phones", () => {
    expect(getNightMoonCenterX(390)).toBeCloseTo(273);
    expect(getNightMoonCenterX(WINDOW_SIDE_MIN_WIDTH - 1)).toBeCloseTo(536.9);
  });
});

describe("getDaySunCenterX", () => {
  it("centres the sun in the side window on wide screens", () => {
    expect(getDaySunCenterX(1440)).toBe(1080);
    expect(getDaySunCenterX(WINDOW_SIDE_MIN_WIDTH)).toBe(576);
  });

  it("centres it in the stacked window on phones and small tablets", () => {
    expect(getDaySunCenterX(390)).toBe(195);
    expect(getDaySunCenterX(WINDOW_SIDE_MIN_WIDTH - 1)).toBeCloseTo(383.5);
  });

  it("keeps the full-screen artwork's sun right of centre at every width", () => {
    expect(getDaySunCenterX(390, "vivid")).toBeCloseTo(292.5);
    expect(getDaySunCenterX(1440, "vivid")).toBe(1080);
  });
});
