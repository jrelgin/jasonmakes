/**
 * Page scrolling that runs on the same clock and curve as a CSS transition,
 * so the page and an element that is changing size can move as one motion.
 * The browser's own smooth scroll has its own duration and easing, which is
 * why it reads as a second movement when paired with a transition.
 */

export type Ease = (progress: number) => number;

/** CSS `cubic-bezier(x1, y1, x2, y2)` as a function of time (0 to 1). */
export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Ease {
  const ax = 3 * x1 - 3 * x2 + 1;
  const bx = 3 * x2 - 6 * x1;
  const cx = 3 * x1;
  const ay = 3 * y1 - 3 * y2 + 1;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;

  const sampleX = (s: number) => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number) => ((ay * s + by) * s + cy) * s;
  const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;

  // The curve parameter whose x is the given time: Newton's method, with
  // bisection as the fallback where the slope is too flat to trust.
  const solve = (x: number) => {
    let s = x;
    for (let i = 0; i < 8; i++) {
      const error = sampleX(s) - x;
      if (Math.abs(error) < 1e-6) return s;
      const slope = slopeX(s);
      if (Math.abs(slope) < 1e-6) break;
      s -= error / slope;
    }
    let lo = 0;
    let hi = 1;
    s = x;
    for (let i = 0; i < 30 && hi - lo > 1e-7; i++) {
      if (sampleX(s) < x) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return s;
  };

  return (progress) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    return sampleY(solve(progress));
  };
}

/** The window's open and close curve: --morph-ease in globals.css. */
export const morphEase = cubicBezier(0.2, 0.7, 0.2, 1);

type GlideOptions = {
  /** ms; 0 jumps straight there. */
  duration: number;
  /** ms before the page starts moving, as a transition-delay would. */
  delay?: number;
  ease?: Ease;
};

/**
 * Scrolls the page to `top`. Stops as soon as the reader scrolls, touches or
 * presses a key, so it never fights them. Returns a function that stops it.
 */
export function glideScroll(
  top: number,
  { duration, delay = 0, ease = morphEase }: GlideOptions,
): () => void {
  const to = Math.max(0, Math.round(top));
  if (duration <= 0 && delay <= 0) {
    window.scrollTo(0, to);
    return () => {};
  }

  let frame = 0;
  let begin: number | null = null;
  // Read where the page is once it starts moving, not when asked.
  let from: number | null = null;

  const stop = () => {
    window.cancelAnimationFrame(frame);
    window.removeEventListener("wheel", stop);
    window.removeEventListener("touchstart", stop);
    window.removeEventListener("keydown", stop);
  };

  const step = (now: number) => {
    if (begin === null) begin = now + delay;
    if (now < begin) {
      frame = window.requestAnimationFrame(step);
      return;
    }
    if (from === null) from = window.scrollY;
    const progress = duration > 0 ? Math.min((now - begin) / duration, 1) : 1;
    window.scrollTo(0, from + (to - from) * ease(progress));
    if (progress < 1) {
      frame = window.requestAnimationFrame(step);
    } else {
      stop();
    }
  };

  window.addEventListener("wheel", stop, { passive: true });
  window.addEventListener("touchstart", stop, { passive: true });
  window.addEventListener("keydown", stop);
  frame = window.requestAnimationFrame(step);
  return stop;
}
