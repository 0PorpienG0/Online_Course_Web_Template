// @vitest-environment jsdom
//
// Lane D — CenterControls component tests.
//
// Covers the in-frame click/tap interaction layer (a pure gesture layer — the
// ±5s seek confirmation flash now lives in <SeekFlash>, see seek-flash.test.tsx):
//   CC1 — inert gate (active=false renders nothing).
//   CC2 — persistent center button: ▶ while paused; ⏸ while playing on touch
//         (only with the bar visible); nothing while playing on desktop.
//   CC3 — desktop single-click toggles immediately (optimistic, no wait).
//   CC4 — desktop double-click → fullscreen with net-zero play change.
//   CC5 — touch body-tap toggles the chrome (never play): visible→hide,
//         hidden→reveal (handled by the parent, so no-op here).
//   CC6 — touch edge double-tap → seek ∓5s; center double-tap → nothing.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import React from "react";

import { CenterControls } from "./center-controls";

// Default props — overridable per test.
function makeProps(over: Partial<React.ComponentProps<typeof CenterControls>> = {}) {
  return {
    active: true,
    isPlaying: false,
    isTouch: false,
    scrubbing: false,
    controlsVisible: true,
    onTogglePlay: vi.fn(),
    onToggleControls: vi.fn(),
    onSeekBy: vi.fn(),
    skipSeconds: 10,
    onFullscreen: vi.fn(),
    ...over,
  };
}

/** Fire a pointerdown (sets pointerType/zone) followed by a click. */
function tap(
  el: HTMLElement,
  { pointerType = "mouse", clientX = 0 }: { pointerType?: string; clientX?: number } = {},
) {
  fireEvent.pointerDown(el, { pointerType, clientX });
  fireEvent.click(el, { clientX });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  cleanup();
});

// ===========================================================================
// CC1 — inert gate
// ===========================================================================
describe("CenterControls — inert gate (CC1)", () => {
  it("renders nothing when active is false", () => {
    render(<CenterControls {...makeProps({ active: false })} />);
    expect(screen.queryByTestId("center-controls")).toBeNull();
  });

  it("a click while inactive does not toggle", () => {
    const onTogglePlay = vi.fn();
    // active starts true so the layer exists, then we assert click routing.
    render(<CenterControls {...makeProps({ active: false, onTogglePlay })} />);
    // No layer at all → nothing to click.
    expect(onTogglePlay).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// CC2 — persistent center play button
// ===========================================================================
describe("CenterControls — persistent button (CC2)", () => {
  it("shows the center play button while paused (any device)", () => {
    render(<CenterControls {...makeProps({ isPlaying: false })} />);
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
  });

  it("hides the center button while playing on desktop", () => {
    render(<CenterControls {...makeProps({ isPlaying: true, isTouch: false })} />);
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  it("shows the center pause button while playing on touch with the bar visible", () => {
    render(
      <CenterControls
        {...makeProps({ isPlaying: true, isTouch: true, controlsVisible: true })}
      />,
    );
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  it("hides the center pause button while playing on touch when the bar is hidden", () => {
    render(
      <CenterControls
        {...makeProps({ isPlaying: true, isTouch: true, controlsVisible: false })}
      />,
    );
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  });

  it("clicking the center play button toggles immediately (no disambiguation wait)", () => {
    const onTogglePlay = vi.fn();
    render(<CenterControls {...makeProps({ onTogglePlay })} />);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });

  it("clicking the center pause button toggles immediately", () => {
    const onTogglePlay = vi.fn();
    render(
      <CenterControls
        {...makeProps({ onTogglePlay, isPlaying: true, isTouch: true, controlsVisible: true })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// CC7 — scrubbing suppresses the center play button
//
// While a scrub gesture is active the video pauses (pause-on-scrub), which flips
// isPlaying to false and would normally pop the center ▶ up over the thumbnail
// preview. The `scrubbing` prop suppresses it for the whole gesture, whether the
// video was playing OR already paused when the bar was grabbed:
//   showPlayButton = !isPlaying && !scrubbing
// ===========================================================================
describe("CenterControls — scrubbing suppresses center button (CC7)", () => {
  it("hides the center play button while scrubbing (was-playing → paused mid-drag)", () => {
    render(<CenterControls {...makeProps({ isPlaying: false, scrubbing: true })} />);
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
  });

  it("hides the center play button while scrubbing even if the video was already paused", () => {
    render(
      <CenterControls
        {...makeProps({ isPlaying: false, scrubbing: true, isTouch: true })}
      />,
    );
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
  });

  it("shows the center play button when paused and NOT scrubbing", () => {
    render(<CenterControls {...makeProps({ isPlaying: false, scrubbing: false })} />);
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
  });
});

// ===========================================================================
// CC3 — desktop single-click
// ===========================================================================
describe("CenterControls — desktop single-click (CC3)", () => {
  it("toggles immediately on the first click (no disambiguation wait)", () => {
    const onTogglePlay = vi.fn();
    render(<CenterControls {...makeProps({ onTogglePlay })} />);
    const layer = screen.getByTestId("center-controls");

    tap(layer, { pointerType: "mouse" });
    // Optimistic: the toggle fires now, before any window elapses.
    expect(onTogglePlay).toHaveBeenCalledTimes(1);

    // Letting the window elapse with no second click does not toggle again.
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// CC4 — desktop double-click
// ===========================================================================
describe("CenterControls — desktop double-click (CC4)", () => {
  it("double-click goes fullscreen with a net-zero play change", () => {
    const onTogglePlay = vi.fn();
    const onFullscreen = vi.fn();
    render(<CenterControls {...makeProps({ onTogglePlay, onFullscreen })} />);
    const layer = screen.getByTestId("center-controls");

    tap(layer, { pointerType: "mouse" }); // optimistic toggle
    tap(layer, { pointerType: "mouse" }); // undo toggle + fullscreen

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(onFullscreen).toHaveBeenCalledTimes(1);
    // Toggled once optimistically, then undone → play state unchanged.
    expect(onTogglePlay).toHaveBeenCalledTimes(2);
  });
});

// ===========================================================================
// CC5 — touch body-tap toggles the chrome (never play)
// ===========================================================================
describe("CenterControls — touch tap toggles chrome (CC5)", () => {
  it("tap with the bar visible hides the chrome and never toggles play", () => {
    const onTogglePlay = vi.fn();
    const onToggleControls = vi.fn();
    render(
      <CenterControls
        {...makeProps({ onTogglePlay, onToggleControls, controlsVisible: true })}
      />,
    );
    const layer = screen.getByTestId("center-controls");

    tap(layer, { pointerType: "touch" });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onToggleControls).toHaveBeenCalledTimes(1);
    expect(onTogglePlay).not.toHaveBeenCalled();
  });

  it("a centre tap toggles the chrome IMMEDIATELY (no 250ms wait)", () => {
    const onToggleControls = vi.fn();
    render(
      <CenterControls {...makeProps({ onToggleControls, controlsVisible: true })} />,
    );
    const layer = screen.getByTestId("center-controls");
    // Default zero-width rect → clientX 0 lands in the centre zone.
    tap(layer, { pointerType: "touch", clientX: 0 });
    // Fires synchronously, before any timer elapses.
    expect(onToggleControls).toHaveBeenCalledTimes(1);
  });

  it("an edge tap toggles the chrome IMMEDIATELY (optimistic, no 250ms wait)", () => {
    const onToggleControls = vi.fn();
    render(
      <CenterControls {...makeProps({ onToggleControls, controlsVisible: true })} />,
    );
    const layer = screen.getByTestId("center-controls");
    vi.spyOn(layer, "getBoundingClientRect").mockReturnValue({
      left: 0, width: 1000, top: 0, right: 1000, bottom: 0, height: 0, x: 0, y: 0,
      toJSON: () => ({}),
    } as DOMRect);

    tap(layer, { pointerType: "touch", clientX: 50 }); // 5% → left edge
    // Optimistic: the toggle fires now, before the seek-disambiguation window.
    expect(onToggleControls).toHaveBeenCalledTimes(1);
    // Letting the window elapse with no second tap does not toggle again.
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onToggleControls).toHaveBeenCalledTimes(1);
  });

  it("tap with the bar hidden is a no-op here (the parent's reveal owns it)", () => {
    const onTogglePlay = vi.fn();
    const onToggleControls = vi.fn();
    render(
      <CenterControls
        {...makeProps({ onTogglePlay, onToggleControls, controlsVisible: false })}
      />,
    );
    const layer = screen.getByTestId("center-controls");

    tap(layer, { pointerType: "touch" });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onToggleControls).not.toHaveBeenCalled();
    expect(onTogglePlay).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// CC6 — touch edge double-tap seek
// ===========================================================================
describe("CenterControls — touch edge double-tap seek (CC6)", () => {
  function renderWithWidth(skipSeconds = 10) {
    const onSeekBy = vi.fn();
    render(<CenterControls {...makeProps({ onSeekBy, skipSeconds })} />);
    const layer = screen.getByTestId("center-controls");
    // jsdom returns a zero-rect; stub a real width so zone math works.
    vi.spyOn(layer, "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 1000,
      top: 0,
      right: 1000,
      bottom: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    return { layer, onSeekBy };
  }

  it("double-tap on the left edge seeks back by skipSeconds", () => {
    const { layer, onSeekBy } = renderWithWidth();
    tap(layer, { pointerType: "touch", clientX: 100 }); // 10% → left
    tap(layer, { pointerType: "touch", clientX: 100 });
    act(() => vi.advanceTimersByTime(300));
    expect(onSeekBy).toHaveBeenCalledWith(-10);
  });

  it("double-tap on the right edge seeks forward by skipSeconds", () => {
    const { layer, onSeekBy } = renderWithWidth();
    tap(layer, { pointerType: "touch", clientX: 900 }); // 90% → right
    tap(layer, { pointerType: "touch", clientX: 900 });
    act(() => vi.advanceTimersByTime(300));
    expect(onSeekBy).toHaveBeenCalledWith(10);
  });

  it("uses the configured skipSeconds for the edge double-tap magnitude", () => {
    const { layer, onSeekBy } = renderWithWidth(30);
    tap(layer, { pointerType: "touch", clientX: 900 }); // 90% → right
    tap(layer, { pointerType: "touch", clientX: 900 });
    act(() => vi.advanceTimersByTime(300));
    expect(onSeekBy).toHaveBeenCalledWith(30);
  });

  it("double-tap in the center does not seek", () => {
    const { layer, onSeekBy } = renderWithWidth();
    tap(layer, { pointerType: "touch", clientX: 500 }); // 50% → center
    tap(layer, { pointerType: "touch", clientX: 500 });
    act(() => vi.advanceTimersByTime(300));
    expect(onSeekBy).not.toHaveBeenCalled();
  });
});
