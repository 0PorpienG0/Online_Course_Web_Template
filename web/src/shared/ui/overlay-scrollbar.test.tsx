// @vitest-environment jsdom
//
// OverlayScrollbar — custom JS-driven scrollbar thumb over a
// native-scrollbar-hidden scroll container (design decision 6, watch-shell
// rail). jsdom never computes real layout (scrollHeight/clientHeight always
// read 0 on a freshly rendered node), so this suite splits in two, matching
// scrubber.tsx's `previewCardLeft` precedent for the same limitation:
//
//   1. `computeThumbMetrics` — the pure sizing/position math — is unit-tested
//      directly against plain dimension objects, no DOM involved.
//   2. Component-level behavior (recompute-on-scroll, drag-to-scroll, hidden
//      native scrollbar) is tested by rendering the real component and then
//      overriding `clientHeight`/`scrollHeight`/`scrollTop` on the live
//      viewport node via `Object.defineProperty` (the standard jsdom
//      workaround for properties jsdom otherwise hardcodes to 0), firing a
//      real `scroll` event to trigger the component's own recompute path.

import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { OverlayScrollbar, computeThumbMetrics } from "./overlay-scrollbar";

// ---------------------------------------------------------------------------
// Part 1 — pure math
// ---------------------------------------------------------------------------

describe("computeThumbMetrics (pure)", () => {
  it("returns null when content fits the viewport (no overflow)", () => {
    expect(
      computeThumbMetrics({ scrollHeight: 400, clientHeight: 400, scrollTop: 0 }),
    ).toBeNull();
    expect(
      computeThumbMetrics({ scrollHeight: 300, clientHeight: 400, scrollTop: 0 }),
    ).toBeNull();
  });

  it("returns null when the viewport hasn't been measured yet (clientHeight 0)", () => {
    expect(
      computeThumbMetrics({ scrollHeight: 0, clientHeight: 0, scrollTop: 0 }),
    ).toBeNull();
  });

  it("sizePct is the viewport/content ratio", () => {
    const metrics = computeThumbMetrics({
      scrollHeight: 800,
      clientHeight: 200,
      scrollTop: 0,
    });
    expect(metrics).not.toBeNull();
    expect(metrics!.sizePct).toBeCloseTo(25);
  });

  it("offsetPct is 0 at the top", () => {
    const metrics = computeThumbMetrics({
      scrollHeight: 800,
      clientHeight: 200,
      scrollTop: 0,
    });
    expect(metrics!.offsetPct).toBeCloseTo(0);
  });

  it("offsetPct is (100 - sizePct) at the bottom (fully scrolled)", () => {
    const metrics = computeThumbMetrics({
      scrollHeight: 800,
      clientHeight: 200,
      scrollTop: 600, // scrollHeight - clientHeight = maxScrollTop
    });
    expect(metrics!.offsetPct).toBeCloseTo(75); // 100 - 25
  });

  it("offsetPct scales linearly with scroll fraction between top and bottom", () => {
    const metrics = computeThumbMetrics({
      scrollHeight: 800,
      clientHeight: 200,
      scrollTop: 300, // half of maxScrollTop (600)
    });
    expect(metrics!.offsetPct).toBeCloseTo(37.5); // half of 75
  });
});

// ---------------------------------------------------------------------------
// Part 2 — component behavior
// ---------------------------------------------------------------------------

/**
 * jsdom hardcodes scrollHeight/clientHeight/scrollTop — override them on the
 * live node so the component's own recompute() reads the geometry a test
 * wants to simulate. scrollTop is given a real get/set backing so the
 * component's `el.scrollTop = x` (drag path) round-trips correctly.
 */
function mockGeometry(
  el: HTMLElement,
  dims: { clientHeight: number; scrollHeight: number; scrollTop?: number },
) {
  Object.defineProperty(el, "clientHeight", { value: dims.clientHeight, configurable: true });
  Object.defineProperty(el, "scrollHeight", { value: dims.scrollHeight, configurable: true });
  let scrollTop = dims.scrollTop ?? 0;
  Object.defineProperty(el, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (v: number) => {
      scrollTop = v;
    },
  });
}

function renderScrollbar() {
  return render(
    <OverlayScrollbar className="test-viewport">
      <p>Line content</p>
    </OverlayScrollbar>,
  );
}

describe("OverlayScrollbar — rendering & native scrollbar hidden", () => {
  it("renders children inside the viewport", () => {
    renderScrollbar();
    expect(screen.getByText("Line content")).toBeInTheDocument();
  });

  it("hides the native scrollbar on the viewport (scrollbar-width + webkit pseudo-element)", () => {
    renderScrollbar();
    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    expect(viewport.className).toContain("[scrollbar-width:none]");
    expect(viewport.className).toContain("[&::-webkit-scrollbar]:hidden");
  });

  it("merges a caller className onto the viewport", () => {
    renderScrollbar();
    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    expect(viewport.className).toContain("test-viewport");
  });

  it("does not render a thumb/track before any measurement (no overflow known yet)", () => {
    renderScrollbar();
    expect(screen.queryByTestId("overlay-scrollbar-thumb")).toBeNull();
    expect(screen.queryByTestId("overlay-scrollbar-track")).toBeNull();
  });
});

describe("OverlayScrollbar — thumb sizing & position (component-level)", () => {
  it("shows a thumb sized to the viewport/content ratio once overflow is measured", () => {
    renderScrollbar();
    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    mockGeometry(viewport, { clientHeight: 200, scrollHeight: 800, scrollTop: 0 });
    fireEvent.scroll(viewport);

    const thumb = screen.getByTestId("overlay-scrollbar-thumb");
    expect(thumb.style.height).toBe("25%");
    expect(thumb.style.top).toBe("0%");
  });

  it("moves the thumb as scrollTop changes", () => {
    renderScrollbar();
    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    mockGeometry(viewport, { clientHeight: 200, scrollHeight: 800, scrollTop: 600 });
    fireEvent.scroll(viewport);

    const thumb = screen.getByTestId("overlay-scrollbar-thumb");
    expect(thumb.style.top).toBe("75%");
  });

  it("hides the thumb again if a later measurement finds no overflow", () => {
    renderScrollbar();
    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    mockGeometry(viewport, { clientHeight: 200, scrollHeight: 800, scrollTop: 0 });
    fireEvent.scroll(viewport);
    expect(screen.getByTestId("overlay-scrollbar-thumb")).toBeInTheDocument();

    mockGeometry(viewport, { clientHeight: 400, scrollHeight: 400, scrollTop: 0 });
    fireEvent.scroll(viewport);
    expect(screen.queryByTestId("overlay-scrollbar-thumb")).toBeNull();
  });
});

describe("OverlayScrollbar — drag-to-scroll", () => {
  it("dragging the thumb scrolls the container proportionally to the drag distance", () => {
    renderScrollbar();
    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    // clientHeight 200, scrollHeight 800 -> sizePct 25 -> thumbPx 50,
    // draggablePx 150, scrollablePx 600 -> factor 4.
    mockGeometry(viewport, { clientHeight: 200, scrollHeight: 800, scrollTop: 0 });
    fireEvent.scroll(viewport);

    const thumb = screen.getByTestId("overlay-scrollbar-thumb");
    fireEvent.pointerDown(thumb, { clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(thumb, { clientY: 130, pointerId: 1 }); // deltaY 30

    expect(viewport.scrollTop).toBe(120); // 30 * factor(4)
    expect(thumb.style.top).toBe("15%"); // (120/600) * 75
  });

  it("clamps the scroll position to the valid [0, maxScrollTop] range", () => {
    renderScrollbar();
    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    mockGeometry(viewport, { clientHeight: 200, scrollHeight: 800, scrollTop: 0 });
    fireEvent.scroll(viewport);

    const thumb = screen.getByTestId("overlay-scrollbar-thumb");
    fireEvent.pointerDown(thumb, { clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(thumb, { clientY: 100000, pointerId: 1 }); // absurd drag

    expect(viewport.scrollTop).toBe(600); // clamped to maxScrollTop
  });

  it("stops updating scroll position once the pointer is released", () => {
    renderScrollbar();
    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    mockGeometry(viewport, { clientHeight: 200, scrollHeight: 800, scrollTop: 0 });
    fireEvent.scroll(viewport);

    const thumb = screen.getByTestId("overlay-scrollbar-thumb");
    fireEvent.pointerDown(thumb, { clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(thumb, { clientY: 130, pointerId: 1 });
    expect(viewport.scrollTop).toBe(120);

    fireEvent.pointerUp(thumb, { clientY: 130, pointerId: 1 });
    fireEvent.pointerMove(thumb, { clientY: 200, pointerId: 1 }); // no active drag anymore

    expect(viewport.scrollTop).toBe(120);
  });

  it("does not throw when the pointer capture APIs are absent (jsdom has none)", () => {
    renderScrollbar();
    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    mockGeometry(viewport, { clientHeight: 200, scrollHeight: 800, scrollTop: 0 });
    fireEvent.scroll(viewport);

    const thumb = screen.getByTestId("overlay-scrollbar-thumb");
    expect(() => {
      fireEvent.pointerDown(thumb, { clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(thumb, { clientY: 130, pointerId: 1 });
      fireEvent.pointerUp(thumb, { clientY: 130, pointerId: 1 });
    }).not.toThrow();
  });
});
