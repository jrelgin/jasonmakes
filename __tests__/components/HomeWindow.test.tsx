import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/components/seascape-canvas", () => ({
  SeascapeCanvas: ({ onHorizon }: { onHorizon?: (y: number) => void }) => {
    onHorizon?.(430);
    return <canvas data-testid="sea" />;
  },
}));

import HomeWindow from "../../src/app/components/HomeWindow";

function mockMedia({ reducedMotion = false, stacked = false } = {}) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    addEventListener: vi.fn(),
    addListener: vi.fn(),
    dispatchEvent: vi.fn(),
    matches: query.includes("reduce")
      ? reducedMotion
      : query.includes("max-width")
        ? stacked
        : false,
    media: query,
    onchange: null,
    removeEventListener: vi.fn(),
    removeListener: vi.fn(),
  }));
}

function renderWindow() {
  const view = render(
    <HomeWindow blurb="It's clear and in the upper 40s here.">
      <p>The readings.</p>
    </HomeWindow>,
  );
  const root = view.container.querySelector(".home-window") as HTMLElement;
  const trigger = screen.getByRole("button", {
    name: "What is this daily current?",
  });
  return { ...view, root, trigger };
}

describe("HomeWindow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockMedia();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shows the sea and the daily note, closed", () => {
    const { root, trigger } = renderWindow();

    expect(screen.getByTestId("sea")).toBeTruthy();
    expect(
      screen.getByText("It's clear and in the upper 40s here."),
    ).toBeTruthy();
    expect(root.dataset.state).toBe("closed");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("opens below the surface and moves focus to its heading", () => {
    const { root, trigger } = renderWindow();

    fireEvent.click(trigger);

    expect(root.dataset.state).toBe("open");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.textContent).toBe("Back to the sea");
    const region = screen.getByRole("region", { name: "Below the surface" });
    expect(trigger.getAttribute("aria-controls")).toBe(region.id);
    expect(screen.getByText("The readings.")).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Below the surface" }),
    );
    expect(root.style.getPropertyValue("--dive")).toMatch(/^-?\d+px$/);
  });

  it("closes on Escape, returns focus, and unmounts after the motion", () => {
    const { root, trigger } = renderWindow();
    fireEvent.click(trigger);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(root.dataset.state).toBe("closing");
    expect(root.style.getPropertyValue("--dive")).toBe("0px");
    expect(document.activeElement).toBe(trigger);
    expect(screen.getByRole("region", { hidden: true })).toBeTruthy();

    act(() => {
      vi.runOnlyPendingTimers();
    });

    expect(root.dataset.state).toBe("closed");
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("closes from the panel's Close button", () => {
    const { root } = renderWindow();
    fireEvent.click(
      screen.getByRole("button", { name: "What is this daily current?" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(root.dataset.state).toBe("closing");
  });

  it("reopens mid-close without unmounting the panel", () => {
    const { root, trigger } = renderWindow();
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(root.dataset.state).toBe("closing");

    fireEvent.click(trigger);
    act(() => {
      vi.runOnlyPendingTimers();
    });

    expect(root.dataset.state).toBe("open");
    expect(
      screen.getByRole("region", { name: "Below the surface" }),
    ).toBeTruthy();
  });

  it("swaps instantly with reduced motion", () => {
    mockMedia({ reducedMotion: true });
    const { root, trigger } = renderWindow();
    fireEvent.click(trigger);
    fireEvent.click(trigger);

    act(() => {
      vi.advanceTimersByTime(0);
    });

    expect(root.dataset.state).toBe("closed");
    expect(screen.queryByRole("region")).toBeNull();
  });

  describe("on phones", () => {
    let scrollY = 0;
    const scrollTo = vi.fn((_x: number, y: number) => {
      scrollY = y;
    });

    beforeEach(() => {
      mockMedia({ stacked: true });
      scrollY = 0;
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
      // The window sits 400px down the page, 360px across.
      vi.spyOn(
        HTMLElement.prototype,
        "getBoundingClientRect",
      ).mockImplementation(
        () =>
          ({
            top: 400 - scrollY,
            height: 360,
            width: 360,
          }) as DOMRect,
      );
    });

    afterEach(() => {
      cleanup();
      vi.unstubAllGlobals();
    });

    it("scrolls the window up while it grows, not after", () => {
      const { trigger } = renderWindow();

      fireEvent.click(trigger);
      act(() => {
        vi.advanceTimersByTime(16 * 4);
      });
      // Already moving a few frames in, well before the 700ms grow ends.
      expect(scrollY).toBeGreaterThan(0);
      expect(scrollY).toBeLessThan(400);

      act(() => {
        vi.advanceTimersByTime(800);
      });
      expect(scrollY).toBe(400);
    });

    it("sinks the sea to where the window's top will end up", () => {
      const { root, trigger } = renderWindow();

      fireEvent.click(trigger);

      // Horizon at 430, top headed for 0: 430 - 24, capped at 60% of 360.
      expect(root.style.getPropertyValue("--dive")).toBe("-216px");
    });
  });
});
