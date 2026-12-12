import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  cubicBezier,
  glideScroll,
  morphEase,
} from "../../src/app/components/glide-scroll";

describe("cubicBezier", () => {
  it("starts at 0 and ends at 1", () => {
    expect(morphEase(0)).toBe(0);
    expect(morphEase(1)).toBe(1);
    expect(morphEase(-0.5)).toBe(0);
    expect(morphEase(1.5)).toBe(1);
  });

  it("matches CSS's own curves", () => {
    const linear = cubicBezier(0, 0, 1, 1);
    expect(linear(0.3)).toBeCloseTo(0.3, 5);
    // CSS `ease` at the halfway point.
    expect(cubicBezier(0.25, 0.1, 0.25, 1)(0.5)).toBeCloseTo(0.8024, 3);
  });

  it("only ever moves forward", () => {
    let last = 0;
    for (let t = 0.01; t <= 1; t += 0.01) {
      const value = morphEase(t);
      expect(value).toBeGreaterThanOrEqual(last);
      last = value;
    }
  });
});

describe("glideScroll", () => {
  let scrollY = 0;
  const scrollTo = vi.fn((_x: number, y: number) => {
    scrollY = y;
  });

  beforeEach(() => {
    vi.useFakeTimers();
    scrollY = 100;
    scrollTo.mockClear();
    vi.stubGlobal("scrollTo", scrollTo);
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      get: () => scrollY,
    });
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
      window.setTimeout(() => cb(Date.now()), 16),
    );
    vi.stubGlobal("cancelAnimationFrame", (id: number) =>
      window.clearTimeout(id),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("eases from where the page is to the target over the duration", () => {
    glideScroll(500, { duration: 700 });

    vi.advanceTimersByTime(16 * 3);
    expect(scrollY).toBeGreaterThan(100);
    expect(scrollY).toBeLessThan(500);

    vi.advanceTimersByTime(800);
    expect(scrollY).toBe(500);
  });

  it("waits out its delay before moving", () => {
    glideScroll(0, { duration: 600, delay: 120 });

    vi.advanceTimersByTime(100);
    expect(scrollTo).not.toHaveBeenCalled();

    vi.advanceTimersByTime(800);
    expect(scrollY).toBe(0);
  });

  it("jumps straight there with no duration", () => {
    glideScroll(320, { duration: 0 });
    expect(scrollY).toBe(320);
  });

  it("lets go when the reader scrolls", () => {
    glideScroll(900, { duration: 700 });
    vi.advanceTimersByTime(16 * 3);
    const held = scrollY;

    window.dispatchEvent(new Event("wheel"));
    vi.advanceTimersByTime(800);

    expect(scrollY).toBe(held);
  });
});
