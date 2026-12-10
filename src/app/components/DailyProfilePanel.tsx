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

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const INTRO_DELAY_MS = 0;
const INTRO_ANIMATION_MS = 1900;

// Open and close are one continuous motion: the panel's box grows or shrinks
// between two measured sizes on a single curve, and the details fade in once
// the box is mostly open (or out before it shrinks). The blurb keeps its
// closed line length while open, so its text never rewraps mid-motion.
// An ease-in-out with a soft landing: the box can travel 500px or more, and a
// front-loaded curve makes that read as a jump rather than a glide.
const MORPH_EASE = "cubic-bezier(0.4, 0, 0.2, 1)";
const MORPH_OPEN_MS = 600;
const MORPH_CLOSE_MS = 480;
const CLOSE_DELAY_MS = 80;
const DETAILS_FADE_IN_DELAY_MS = 300;
const DETAILS_FADE_IN_MS = 320;
const DETAILS_FADE_OUT_MS = 140;
const CLOSE_TOTAL_MS = CLOSE_DELAY_MS + MORPH_CLOSE_MS;

type Size = { width: number; height: number };

// What the open panel holds fixed from the closed caption: the slot's height,
// so nothing else on the page moves, and the blurb's width, so it doesn't
// rewrap.
type Pinned = { height: number; blurbWidth: number };

const px = (size: Size) => ({
  width: `${size.width}px`,
  height: `${size.height}px`,
});

export default function DailyProfilePanel({
  blurb,
  children,
}: {
  blurb: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [entered, setEntered] = useState(false);
  // True from the moment it opens until the close motion has finished: the
  // panel floats out of its slot and the details stay mounted.
  const [expanded, setExpanded] = useState(false);
  const [pinned, setPinned] = useState<Pinned | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const blurbRef = useRef<HTMLElement>(null);
  const dialogId = useId();
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const morphRef = useRef<Animation | null>(null);
  const fadeRef = useRef<Animation | null>(null);
  // Set when opening: the panel's size the open motion starts from.
  const openFromRef = useRef<Size | null>(null);
  const reducedMotionRef = useRef(false);
  const expandedRef = useRef(false);
  expandedRef.current = expanded;
  const pinnedRef = useRef<Pinned | null>(null);
  pinnedRef.current = pinned;

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const stopMotion = useCallback(() => {
    morphRef.current?.cancel();
    fadeRef.current?.cancel();
    morphRef.current = null;
    fadeRef.current = null;
    if (dialogRef.current) dialogRef.current.style.width = "";
  }, []);

  const canAnimate = useCallback(
    () =>
      !reducedMotionRef.current &&
      typeof panelRef.current?.animate === "function",
    [],
  );

  const closePanel = useCallback(() => {
    if (!expandedRef.current) return;

    setOpen(false);

    const focusTarget = previouslyFocusedRef.current ?? triggerRef.current;
    focusTarget?.focus();
    clearCloseTimer();

    const finishClose = () => {
      closeTimerRef.current = null;
      setExpanded(false);
      setPinned(null);
    };

    const panel = panelRef.current;
    const shell = shellRef.current;

    if (reducedMotionRef.current) {
      stopMotion();
      finishClose();
      return;
    }

    if (!panel || !shell || !canAnimate()) {
      closeTimerRef.current = window.setTimeout(finishClose, CLOSE_TOTAL_MS);
      return;
    }

    // Start from wherever the panel is now (it may still be opening) and end
    // at the closed caption's size.
    const rect = panel.getBoundingClientRect();
    const from = { width: rect.width, height: rect.height };
    const to = {
      width: shell.getBoundingClientRect().width,
      height: pinnedRef.current?.height ?? shell.offsetHeight,
    };
    const dialog = dialogRef.current;
    const dialogOpacity = dialog ? getComputedStyle(dialog).opacity : "1";

    stopMotion();

    if (dialog) {
      fadeRef.current = dialog.animate(
        [{ opacity: dialogOpacity }, { opacity: 0 }],
        { duration: DETAILS_FADE_OUT_MS, easing: "ease-out", fill: "forwards" },
      );
    }

    const morph = panel.animate([px(from), px(to)], {
      duration: MORPH_CLOSE_MS,
      delay: CLOSE_DELAY_MS,
      easing: MORPH_EASE,
      fill: "both",
    });
    morphRef.current = morph;
    // A cancelled close (reopened midway) rejects; nothing to finish then.
    morph.finished.then(finishClose, () => {});
  }, [canAnimate, clearCloseTimer, stopMotion]);

  const openPanel = useCallback(() => {
    clearCloseTimer();
    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : triggerRef.current;

    const shell = shellRef.current;
    const panel = panelRef.current;

    if (shell && !expandedRef.current) {
      setPinned({
        height: shell.offsetHeight,
        blurbWidth: blurbRef.current?.offsetWidth ?? shell.offsetWidth,
      });
    }

    if (panel && canAnimate()) {
      const rect = panel.getBoundingClientRect();
      openFromRef.current = { width: rect.width, height: rect.height };
    }

    stopMotion();
    setExpanded(true);
    setOpen(true);
  }, [canAnimate, clearCloseTimer, stopMotion]);

  const togglePanel = useCallback(() => {
    if (!ready) return;

    if (open) {
      closePanel();
    } else {
      openPanel();
    }
  }, [closePanel, open, openPanel, ready]);

  const trapFocus = useCallback((event: KeyboardEvent) => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    ).filter((element) => element.offsetParent !== null);

    if (focusable.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePanel();
      }

      if (event.key === "Tab") {
        trapFocus(event);
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [closePanel, open, trapFocus]);

  useLayoutEffect(() => {
    if (!open || !expanded) return;
    closeRef.current?.focus({ preventScroll: true });
  }, [expanded, open]);

  // Open motion. Runs after the open layout is in place but before paint, so
  // the panel's final size can be measured and the motion started from the
  // closed size without a flash.
  useLayoutEffect(() => {
    const from = openFromRef.current;
    const panel = panelRef.current;
    if (!open || !expanded || !from || !panel) return;
    openFromRef.current = null;

    const rect = panel.getBoundingClientRect();
    const to = { width: rect.width, height: rect.height };
    const dialog = dialogRef.current;

    // Lay the details out at their final width for the whole motion, so they
    // don't rewrap as the box grows; the box clips them until it's there.
    if (dialog) dialog.style.width = `${dialog.offsetWidth}px`;

    const morph = panel.animate([px(from), px(to)], {
      duration: MORPH_OPEN_MS,
      easing: MORPH_EASE,
    });
    morphRef.current = morph;
    morph.finished.then(
      () => {
        if (morphRef.current === morph) morphRef.current = null;
        if (dialog) dialog.style.width = "";
      },
      () => {},
    );

    if (dialog) {
      fadeRef.current = dialog.animate(
        [
          { opacity: 0, transform: "translate3d(0, 0.5rem, 0)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: DETAILS_FADE_IN_MS,
          delay: DETAILS_FADE_IN_DELAY_MS,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
          fill: "backwards",
        },
      );
    }
  }, [expanded, open]);

  // Closed: the panel is back in its slot, at the size the close motion
  // ended on, so the motion's held end state can go.
  useLayoutEffect(() => {
    if (!expanded) stopMotion();
  }, [expanded, stopMotion]);

  useEffect(() => {
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    reducedMotionRef.current = reducedMotion;

    if (reducedMotion) {
      setReady(true);
      setEntered(true);
      return;
    }

    const readyTimer = window.setTimeout(() => {
      setReady(true);
    }, INTRO_DELAY_MS);

    const enteredTimer = window.setTimeout(() => {
      setEntered(true);
    }, INTRO_DELAY_MS + INTRO_ANIMATION_MS);

    return () => {
      window.clearTimeout(readyTimer);
      window.clearTimeout(enteredTimer);
    };
  }, []);

  useEffect(
    () => () => {
      clearCloseTimer();
      morphRef.current?.cancel();
      fadeRef.current?.cancel();
    },
    [clearCloseTimer],
  );

  return (
    <div
      ref={shellRef}
      className="daily-profile-shell"
      data-entered={entered}
      data-floating={expanded}
      style={
        pinned === null
          ? undefined
          : ({
              height: pinned.height,
              "--daily-blurb-width": `${pinned.blurbWidth}px`,
            } as CSSProperties)
      }
      data-open={open}
      data-ready={ready}
    >
      {open && (
        <button
          type="button"
          className="daily-profile-backdrop"
          aria-label="Close profile details"
          onClick={closePanel}
          tabIndex={-1}
        />
      )}

      <aside
        ref={panelRef}
        className="daily-profile-panel"
        data-open={open}
        aria-label="Daily profile"
      >
        <figure ref={blurbRef} className="daily-profile-blurb">
          <blockquote>{blurb}</blockquote>
        </figure>

        <div className="daily-profile-actions">
          <button
            ref={triggerRef}
            type="button"
            aria-expanded={open}
            aria-controls={dialogId}
            disabled={!ready}
            onClick={togglePanel}
            className="daily-profile-trigger"
          >
            What is this daily current?
          </button>
        </div>

        {expanded && (
          <dialog
            ref={dialogRef}
            id={dialogId}
            open
            aria-modal="true"
            aria-hidden={!open}
            aria-labelledby={titleId}
            inert={!open}
            tabIndex={-1}
            className="daily-profile-dialog"
          >
            <div className="daily-profile-dialog__inner">
              <div className="daily-profile-dialog__header">
                <h2 id={titleId}>Below the surface</h2>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={closePanel}
                  className="daily-profile-close"
                >
                  Close
                </button>
              </div>
              <div className="daily-profile-dialog__body">{children}</div>
            </div>
          </dialog>
        )}
      </aside>
    </div>
  );
}
