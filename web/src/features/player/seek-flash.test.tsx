// @vitest-environment jsdom
//
// Lane D — SeekFlash component tests.
//
// The edge-hugging seek confirmation overlay. Driven by a signal owned by
// CoursePlayer's seek choke point; here we test the presentational contract.
//   SF1 — null signal renders nothing.
//   SF2 — back / forward render the player-flash pill with the right data-flash.
//   SF3 — the pill hugs the matching edge.
//   SF4 — a new key re-mounts the pill (so the animation re-plays on repeats).
//   SF5 — the pill shows the configured seconds magnitude.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import { SeekFlash } from "./seek-flash";

// SeekFlash reads prefers-reduced-motion when it renders.
function setupMatchMedia(prefersReducedMotion = false) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches:
        prefersReducedMotion && query.includes("prefers-reduced-motion: reduce"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

beforeEach(() => setupMatchMedia());
afterEach(() => cleanup());

// ===========================================================================
// SF1 — null gate
// ===========================================================================
describe("SeekFlash — null gate (SF1)", () => {
  it("renders nothing when flash is null", () => {
    render(<SeekFlash flash={null} />);
    expect(screen.queryByTestId("player-flash")).toBeNull();
  });
});

// ===========================================================================
// SF2 — direction → data-flash
// ===========================================================================
describe("SeekFlash — direction (SF2)", () => {
  it("back → data-flash='seek-back'", () => {
    render(<SeekFlash flash={{ dir: "back", seconds: 10, key: 1 }} />);
    expect(screen.getByTestId("player-flash")).toHaveAttribute(
      "data-flash",
      "seek-back",
    );
  });

  it("forward → data-flash='seek-forward'", () => {
    render(<SeekFlash flash={{ dir: "forward", seconds: 10, key: 1 }} />);
    expect(screen.getByTestId("player-flash")).toHaveAttribute(
      "data-flash",
      "seek-forward",
    );
  });
});

// ===========================================================================
// SF3 — edge placement
// ===========================================================================
describe("SeekFlash — edge placement (SF3)", () => {
  it("back hugs the left edge, forward hugs the right edge", () => {
    const { rerender } = render(
      <SeekFlash flash={{ dir: "back", seconds: 10, key: 1 }} />,
    );
    // The flash pill's positioning wrapper is its parent.
    expect(screen.getByTestId("player-flash").parentElement?.className).toContain(
      "justify-start",
    );

    rerender(<SeekFlash flash={{ dir: "forward", seconds: 10, key: 2 }} />);
    expect(screen.getByTestId("player-flash").parentElement?.className).toContain(
      "justify-end",
    );
  });
});

// ===========================================================================
// SF4 — key re-mounts the pill (animation re-plays on same-direction repeats)
// ===========================================================================
describe("SeekFlash — key re-mount (SF4)", () => {
  it("a new key yields a different DOM node for the same direction", () => {
    const { rerender } = render(
      <SeekFlash flash={{ dir: "forward", seconds: 10, key: 1 }} />,
    );
    const first = screen.getByTestId("player-flash");

    rerender(<SeekFlash flash={{ dir: "forward", seconds: 10, key: 2 }} />);
    const second = screen.getByTestId("player-flash");

    expect(second).not.toBe(first);
  });
});

// ===========================================================================
// SF5 — seconds magnitude is rendered
// ===========================================================================
describe("SeekFlash — seconds magnitude (SF5)", () => {
  it("renders the configured seconds in the pill", () => {
    render(<SeekFlash flash={{ dir: "forward", seconds: 30, key: 1 }} />);
    expect(screen.getByTestId("player-flash")).toHaveTextContent("30");
  });
});
