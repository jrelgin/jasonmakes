"use client";

import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { SeascapeCanvas } from "@/components/seascape-canvas";

import { glideScroll } from "./glide-scroll";

type HomeWindowProps = {
  /** The daily note, shown as the window's caption. */
  blurb: string;
  /** What's below the surface: rows that rise in when the window opens. */
  children: ReactNode;
};

type Phase = "closed" | "open" | "closing";

/** Matches the longest close transition in globals.css (.home-window). */
const CLOSE_MS = 820;
/** The phone window's grow and shrink in globals.css (.home-window__stage).
 *  The page scrolls on the same clock and curve so it's one motion. */
const GROW_MS = 700;
const SHRINK_MS = 600;
const SHRINK_DELAY_MS = 120;
/** Pointer parallax travel, px each way, and how much of it remains while open. */
const DRIFT_X = 8;
const DRIFT_Y = 6;
const DRIFT_OPEN = 0.35;
const DRIFT_EASE = 0.08;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const FINE_POINTER = "(hover: hover) and (pointer: fine)";
const STACKED = "(max-width: 767px)";

function matches(query: string): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.(query).matches;
}

/** Room the frame leaves above itself when scrolled to (clears the nav). */
function scrollMargin(element: Element): number {
  return Number.parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
}

/**
 * The homepage's round window onto the sea.
 *
 * The live seascape canvas sits in a `position: fixed`, viewport-sized layer
 * inside `.home-window__frame`, whose clip-path cuts the circle. The canvas
 * keeps its full-screen composition (the engine puts the sun on the window's
 * centre: 75% of the width beside the content, mid-screen when stacked) and
 * only the circle shows. Nothing between the frame and the
 * page root may set transform, filter, contain or will-change: any of them
 * would make the frame the fixed layer's containing block, and the canvas
 * would rebuild at circle size.
 *
 * "What is this daily current?" opens the window: the circle squares off, the
 * view sinks below the horizon, and the readings rise in on deep water. On
 * stacked (phone) layouts the open window grows to the readings' full height
 * (--win-fit) so the page is the only thing that scrolls; beside the content
 * it stays square and the readings scroll inside it. As the phone window grows
 * (or shrinks) the page scrolls with it, on the same clock and curve, to bring
 * the window's top up under the nav, so the reader sees one motion.
 */
export default function HomeWindow({ blurb, children }: HomeWindowProps) {
  const [phase, setPhase] = useState<Phase>("closed");
  const phaseRef = useRef<Phase>("closed");
  phaseRef.current = phase;

  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const driftRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const horizonRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const glideRef = useRef<(() => void) | null>(null);
  /** Where the page should scroll to once the opening window is in the DOM. */
  const openScrollRef = useRef<number | null>(null);

  const panelId = useId();
  const headingId = useId();
  const isOpen = phase === "open";
  const panelMounted = phase !== "closed";

  const handleHorizon = useCallback((y: number) => {
    horizonRef.current = y;
  }, []);

  const openWindow = useCallback(() => {
    window.clearTimeout(closeTimerRef.current);
    glideRef.current?.();
    const root = rootRef.current;
    const frame = frameRef.current;
    if (root && frame) {
      const rect = frame.getBoundingClientRect();
      // On phones the page scrolls the window's top up under the nav as it
      // opens, so aim the sink at where the top will be, not where it is.
      let top = rect.top;
      if (matches(STACKED)) {
        const target = Math.max(
          0,
          window.scrollY + rect.top - scrollMargin(frame),
        );
        openScrollRef.current = target;
        top -= target - window.scrollY;
      }
      // Sink until the horizon sits just inside the top edge, then stop: the
      // front rows of waves stay in view above the readings.
      const horizon = horizonRef.current ?? window.innerHeight * 0.5;
      const pan = Math.min(Math.max(horizon - top - 24, 0), rect.width * 0.6);
      root.style.setProperty("--dive", `${-Math.round(pan)}px`);
    }
    setPhase("open");
  }, []);

  const closeWindow = useCallback(() => {
    if (phaseRef.current !== "open") return;
    glideRef.current?.();
    openScrollRef.current = null;
    rootRef.current?.style.setProperty("--dive", "0px");
    setPhase("closing");
    triggerRef.current?.focus({ preventScroll: true });
    // On phones the reader may be deep in the readings; once the window
    // shrinks back to a circle they'd be left below it. Bring its top back
    // under the nav as it shrinks, and never past where the shorter page ends.
    const frame = frameRef.current;
    if (matches(STACKED) && frame) {
      const rect = frame.getBoundingClientRect();
      const margin = scrollMargin(frame);
      const shrink = Math.max(rect.height - rect.width, 0);
      const end =
        document.documentElement.scrollHeight - window.innerHeight - shrink;
      let target = window.scrollY;
      if (rect.top < margin - 1) target += rect.top - margin;
      target = Math.max(0, Math.min(target, end));
      if (Math.abs(target - window.scrollY) > 1) {
        const reduced = matches(REDUCED_MOTION);
        glideRef.current = glideScroll(target, {
          duration: reduced ? 0 : SHRINK_MS,
          delay: reduced ? 0 : SHRINK_DELAY_MS,
        });
      }
    }
    closeTimerRef.current = window.setTimeout(
      () => setPhase("closed"),
      matches(REDUCED_MOTION) ? 0 : CLOSE_MS,
    );
  }, []);

  const toggle = useCallback(() => {
    if (phaseRef.current === "open") {
      closeWindow();
    } else {
      openWindow();
    }
  }, [closeWindow, openWindow]);

  // Opening hands focus to the panel's heading so screen readers land on it.
  useEffect(() => {
    if (phase === "open") {
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [phase]);

  // Escape closes, wherever focus is.
  useEffect(() => {
    if (phase !== "open") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeWindow();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [phase, closeWindow]);

  useEffect(
    () => () => {
      window.clearTimeout(closeTimerRef.current);
      glideRef.current?.();
    },
    [],
  );

  // Scroll cues: where the reader is in the panel, and whether there's more.
  useEffect(() => {
    if (!panelMounted) return;
    const panel = panelRef.current;
    const scroller = scrollerRef.current;
    if (!panel || !scroller) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const max = scroller.scrollHeight - scroller.clientHeight;
      const progress = max > 1 ? scroller.scrollTop / max : 1;
      panel.dataset.overflow = String(max > 1);
      panel.dataset.atTop = String(scroller.scrollTop < 4);
      panel.dataset.atEnd = String(progress > 0.98);
      panel.style.setProperty("--scroll", progress.toFixed(3));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    scroller.addEventListener("scroll", schedule, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(schedule);
    observer?.observe(scroller);
    if (scroller.firstElementChild) {
      observer?.observe(scroller.firstElementChild);
    }
    return () => {
      scroller.removeEventListener("scroll", schedule);
      observer?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [panelMounted]);

  // The readings' height, for phones, where the open window grows to fit them
  // (globals.css uses --win-fit only on stacked layouts). A layout effect, so
  // the window grows straight to its full height from the first frame.
  useLayoutEffect(() => {
    if (!panelMounted) return;
    const root = rootRef.current;
    const content = contentRef.current;
    if (!root || !content) return;

    const measure = () => {
      root.style.setProperty(
        "--win-fit",
        `${Math.ceil(content.offsetHeight)}px`,
      );
    };
    measure();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    observer?.observe(content);
    return () => observer?.disconnect();
  }, [panelMounted]);

  // Phones: scroll the page as the window grows, on the same clock and curve
  // (after --win-fit above, so the page is already tall enough to get there).
  useLayoutEffect(() => {
    if (phase !== "open") return;
    const target = openScrollRef.current;
    openScrollRef.current = null;
    if (target === null || Math.abs(target - window.scrollY) <= 1) return;
    glideRef.current = glideScroll(target, {
      duration: matches(REDUCED_MOTION) ? 0 : GROW_MS,
    });
  }, [phase]);

  // Pointer parallax: the sea drifts a few px against the page, as if seen
  // through a real opening. Fine pointers only; off for reduced motion.
  useEffect(() => {
    const drift = driftRef.current;
    if (!drift || !matches(FINE_POINTER) || matches(REDUCED_MOTION)) return;

    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    let frame = 0;

    const step = () => {
      const damp = phaseRef.current === "open" ? DRIFT_OPEN : 1;
      current.x += (target.x * damp - current.x) * DRIFT_EASE;
      current.y += (target.y * damp - current.y) * DRIFT_EASE;
      const x = current.x.toFixed(2);
      const y = current.y.toFixed(2);
      drift.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      const settled =
        Math.abs(target.x * damp - current.x) < 0.05 &&
        Math.abs(target.y * damp - current.y) < 0.05;
      frame = settled ? 0 : window.requestAnimationFrame(step);
    };
    const wake = () => {
      if (!frame) frame = window.requestAnimationFrame(step);
    };
    const onMove = (event: PointerEvent) => {
      target.x = -(event.clientX / window.innerWidth - 0.5) * 2 * DRIFT_X;
      target.y = -(event.clientY / window.innerHeight - 0.5) * 2 * DRIFT_Y;
      wake();
    };
    const onLeave = () => {
      target.x = 0;
      target.y = 0;
      wake();
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={rootRef} className="home-window" data-state={phase}>
      <div className="home-window__stage">
        <svg
          className="home-window__arcs"
          viewBox="-1.3 -1.3 2.6 2.6"
          aria-hidden="true"
          focusable="false"
        >
          <circle r="1.056" strokeOpacity="0.13" />
          <circle r="1.121" strokeOpacity="0.095" />
          <circle r="1.198" strokeOpacity="0.065" />
          <circle r="1.286" strokeOpacity="0.04" />
        </svg>
        <div className="home-window__ring" aria-hidden="true" />

        <div ref={frameRef} className="home-window__frame">
          <div className="home-window__sea">
            <div ref={driftRef} className="home-window__drift">
              <div className="home-window__dive">
                <SeascapeCanvas onHorizon={handleHorizon} />
              </div>
            </div>
          </div>
          <div className="home-window__shade" aria-hidden="true" />

          {panelMounted && (
            <div
              ref={panelRef}
              id={panelId}
              className="home-window__panel"
              role="region"
              aria-labelledby={headingId}
            >
              <div className="home-window__deep" aria-hidden="true" />
              <div
                ref={scrollerRef}
                className="home-window__scroller"
                // biome-ignore lint/a11y/noNoninteractiveTabindex: lets keyboard users scroll the panel
                tabIndex={0}
              >
                <div ref={contentRef} className="home-window__content">
                  <div
                    className="home-window__head home-window__rise"
                    style={{ "--rise": 0 } as CSSProperties}
                  >
                    <h2
                      ref={headingRef}
                      id={headingId}
                      tabIndex={-1}
                      className="home-window__title"
                    >
                      Below the surface
                    </h2>
                    <button
                      type="button"
                      className="home-window__close"
                      onClick={closeWindow}
                    >
                      Close
                    </button>
                  </div>
                  {children}
                </div>
              </div>
              <div className="home-window__rail" aria-hidden="true">
                <span className="home-window__thumb" />
              </div>
              <p className="home-window__hint" aria-hidden="true">
                Scroll for more <span>&darr;</span>
              </p>
            </div>
          )}
        </div>
      </div>

      <div
        className="home-window__caption u-rise"
        // Last beat of the homepage load sequence (docs/motion.md).
        style={{ "--rise": 7 } as CSSProperties}
      >
        <p className="home-window__blurb">{blurb}</p>
        <button
          ref={triggerRef}
          type="button"
          className="home-window__trigger"
          aria-expanded={isOpen}
          aria-controls={panelMounted ? panelId : undefined}
          onClick={toggle}
        >
          {isOpen ? "Back to the sea" : "What is this daily current?"}
        </button>
      </div>
    </div>
  );
}
