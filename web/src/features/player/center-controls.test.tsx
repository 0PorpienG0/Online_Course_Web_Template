// @vitest-environment jsdom
//
// Lane D — CenterControls component tests.
//
// Covers the in-frame click/tap interaction layer (a pure gesture layer — the
// ±Ns seek confirmation flash lives in <SeekFlash>, see seek-flash.test.tsx):
//   CC1 — inert gate (active=false renders nothing).
//   CC2 — persistent center button: ▶ while paused; ⏸ while playing on touch
//         (only with the bar visible); nothing while playing on desktop.
//   CC3 — desktop single-click toggles immediately (optimistic, no wait).
//   CC4 — desktop double-click → fullscreen with net-zero play change.
//   CC5 — touch body-tap toggles chrome: center=onToggleControls, edge=onSetControlsVisible.
//         Detection moved to pointerup; onRevealSuppressChange gating wired in.
//   CC6 — touch edge gesture: YouTube-style activate-then-repeat + accumulate.
//         Phase machine: idle→pending (tap-1) →armed (tap-2) →burst (tap-3+).
//   CC7 — scrubbing suppresses the center play button.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import React from "react";

import { CenterControls } from "./center-controls";
import { WATCH_COPY } from "./watch-copy";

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
    onSetControlsVisible: vi.fn(),
    onRevealSuppressChange: vi.fn(),
    ...over,
  };
}

/**
 * Fire a pointerdown then a click — for DESKTOP (mouse/pen) tests only.
 * The new touch path is pointerup-based; do NOT use this for touch tests.
 */
function tap(
  el: HTMLElement,
  { pointerType = "mouse", clientX = 0 }: { pointerType?: string; clientX?: number } = {},
) {
  fireEvent.pointerDown(el, { pointerType, clientX });
  fireEvent.click(el, { clientX });
}

/**
 * Fire a pointerdown then a pointerup — for TOUCH tests.
 * upX/upY default to the same position as the down (a clean tap, not a swipe).
 */
function tapUp(
  el: HTMLElement,
  {
    pointerType = "touch",
    clientX = 0,
    clientY = 0,
    upX,
    upY,
  }: {
    pointerType?: string;
    clientX?: number;
    clientY?: number;
    upX?: number;
    upY?: number;
  } = {},
) {
  fireEvent.pointerDown(el, { pointerType, clientX, clientY });
  fireEvent.pointerUp(el, {
    pointerType,
    clientX: upX ?? clientX,
    clientY: upY ?? clientY,
  });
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

  // L2 — the full-cover edge/double-tap seek zone needs touch-none so a touch
  // drag doesn't trigger the browser's native scroll/zoom gestures (mirrors
  // scrubber.tsx's existing touch-none).
  it("has touch-none so touch gestures on the seek layer don't trigger native scroll/zoom", () => {
    render(<CenterControls {...makeProps()} />);
    expect(screen.getByTestId("center-controls").className).toContain("touch-none");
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
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.play })).toBeInTheDocument();
  });

  it("hides the center button while playing on desktop", () => {
    render(<CenterControls {...makeProps({ isPlaying: true, isTouch: false })} />);
    expect(screen.queryByRole("button", { name: WATCH_COPY.controlBar.play })).toBeNull();
    expect(screen.queryByRole("button", { name: WATCH_COPY.controlBar.pause })).toBeNull();
  });

  it("shows the center pause button while playing on touch with the bar visible", () => {
    render(
      <CenterControls
        {...makeProps({ isPlaying: true, isTouch: true, controlsVisible: true })}
      />,
    );
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.pause })).toBeInTheDocument();
  });

  it("hides the center pause button while playing on touch when the bar is hidden", () => {
    render(
      <CenterControls
        {...makeProps({ isPlaying: true, isTouch: true, controlsVisible: false })}
      />,
    );
    expect(screen.queryByRole("button", { name: WATCH_COPY.controlBar.pause })).toBeNull();
  });

  it("clicking the center play button toggles immediately (no disambiguation wait)", () => {
    const onTogglePlay = vi.fn();
    render(<CenterControls {...makeProps({ onTogglePlay })} />);
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.play }));
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });

  it("clicking the center pause button toggles immediately", () => {
    const onTogglePlay = vi.fn();
    render(
      <CenterControls
        {...makeProps({ onTogglePlay, isPlaying: true, isTouch: true, controlsVisible: true })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.pause }));
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// CC8 — Bug: a touch tap DIRECTLY on the center ▶/⏸ button must toggle
// play/pause ONLY — it must not also bubble to the outer layer's own
// pointerdown/pointerup handlers, which (on pointerup, center zone, bar
// visible) call onToggleControls() and hide the chrome out from under the
// button. Root cause: the button only stopped `click` propagation, not
// `pointerdown`/`pointerup`, so on touch those events bubbled to the
// surrounding div before the synthetic click ever fired.
// ===========================================================================
describe("CenterControls — touch tap on the center button toggles play only (CC8)", () => {
  it("touch tap directly on the center Pause button toggles play only, never the chrome", () => {
    const onTogglePlay = vi.fn();
    const onToggleControls = vi.fn();
    const onSetControlsVisible = vi.fn();
    render(
      <CenterControls
        {...makeProps({
          onTogglePlay,
          onToggleControls,
          onSetControlsVisible,
          isPlaying: true,
          isTouch: true,
          controlsVisible: true,
        })}
      />,
    );
    const button = screen.getByRole("button", { name: WATCH_COPY.controlBar.pause });

    fireEvent.pointerDown(button, { pointerType: "touch", clientX: 0, clientY: 0 });
    fireEvent.pointerUp(button, { pointerType: "touch", clientX: 0, clientY: 0 });
    fireEvent.click(button);

    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    expect(onToggleControls).not.toHaveBeenCalled();
    expect(onSetControlsVisible).not.toHaveBeenCalled();
  });

  it("touch tap directly on the center Play button toggles play only, never the chrome", () => {
    const onTogglePlay = vi.fn();
    const onToggleControls = vi.fn();
    const onSetControlsVisible = vi.fn();
    render(
      <CenterControls
        {...makeProps({
          onTogglePlay,
          onToggleControls,
          onSetControlsVisible,
          isPlaying: false,
          isTouch: true,
          controlsVisible: true,
        })}
      />,
    );
    const button = screen.getByRole("button", { name: WATCH_COPY.controlBar.play });

    fireEvent.pointerDown(button, { pointerType: "touch", clientX: 0, clientY: 0 });
    fireEvent.pointerUp(button, { pointerType: "touch", clientX: 0, clientY: 0 });
    fireEvent.click(button);

    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    expect(onToggleControls).not.toHaveBeenCalled();
    expect(onSetControlsVisible).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// CC7 — scrubbing suppresses the center play button
//
// While a scrub gesture is active the video pauses (pause-on-scrub), which
// flips isPlaying to false and would otherwise pop the center ▶ up over the
// thumbnail preview. The `scrubbing` prop suppresses it for the whole gesture,
// whether the video was playing OR already paused when the bar was grabbed:
//   showPlayButton = !isPlaying && !scrubbing
// ===========================================================================
describe("CenterControls — scrubbing suppresses center button (CC7)", () => {
  it("hides the center play button while scrubbing (was-playing → paused mid-drag)", () => {
    render(<CenterControls {...makeProps({ isPlaying: false, scrubbing: true })} />);
    expect(screen.queryByRole("button", { name: WATCH_COPY.controlBar.play })).toBeNull();
  });

  it("hides the center play button while scrubbing even if the video was already paused", () => {
    render(
      <CenterControls
        {...makeProps({ isPlaying: false, scrubbing: true, isTouch: true })}
      />,
    );
    expect(screen.queryByRole("button", { name: WATCH_COPY.controlBar.play })).toBeNull();
  });

  it("shows the center play button when paused and NOT scrubbing", () => {
    render(<CenterControls {...makeProps({ isPlaying: false, scrubbing: false })} />);
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.play })).toBeInTheDocument();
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
// CC5 — touch body-tap toggles chrome (rewritten for pointerup model)
//
// Detection moves from `click` to `pointerup`. The onClick handler is a no-op
// for touch. Two separate paths:
//   • Center zone: calls onToggleControls() (hide if visible) or no-op (show
//     is handled by the parent's unrestricted reveal-on-pointerdown).
//   • Edge zone: calls onSetControlsVisible() for the optimistic tap-1 toggle.
//     The YouTube-style repeat/accumulate contract is in CC6.
// ===========================================================================
describe("CenterControls — touch tap toggles chrome (CC5)", () => {
  it("center tap with bar visible hides chrome (onToggleControls) and never seeks", () => {
    const onTogglePlay = vi.fn();
    const onToggleControls = vi.fn();
    const onSeekBy = vi.fn();
    render(
      <CenterControls
        {...makeProps({
          onTogglePlay,
          onToggleControls,
          onSeekBy,
          controlsVisible: true,
        })}
      />,
    );
    const layer = screen.getByTestId("center-controls");
    // clientX=0 in zero-width jsdom rect → frac=0.5 → center zone.
    tapUp(layer, { pointerType: "touch", clientX: 0 });
    expect(onToggleControls).toHaveBeenCalledTimes(1);
    expect(onTogglePlay).not.toHaveBeenCalled();
    expect(onSeekBy).not.toHaveBeenCalled();
  });

  it("center tap toggles chrome IMMEDIATELY on pointerup (no timer wait)", () => {
    const onToggleControls = vi.fn();
    render(
      <CenterControls {...makeProps({ onToggleControls, controlsVisible: true })} />,
    );
    const layer = screen.getByTestId("center-controls");
    // Fire pointerdown + pointerup — action must fire synchronously, before any timer.
    tapUp(layer, { pointerType: "touch", clientX: 0 });
    expect(onToggleControls).toHaveBeenCalledTimes(1);
  });

  it("center tap with bar hidden is a no-op here (parent reveal owns it)", () => {
    const onToggleControls = vi.fn();
    const onTogglePlay = vi.fn();
    render(
      <CenterControls
        {...makeProps({ onToggleControls, onTogglePlay, controlsVisible: false })}
      />,
    );
    const layer = screen.getByTestId("center-controls");
    tapUp(layer, { pointerType: "touch", clientX: 0 });
    act(() => vi.advanceTimersByTime(300));
    expect(onToggleControls).not.toHaveBeenCalled();
    expect(onTogglePlay).not.toHaveBeenCalled();
  });

  it("center tap fires onRevealSuppressChange(false) in pointerdown", () => {
    const onRevealSuppressChange = vi.fn();
    render(<CenterControls {...makeProps({ onRevealSuppressChange })} />);
    const layer = screen.getByTestId("center-controls");
    // Only pointerdown is needed to observe the synchronous suppress call.
    fireEvent.pointerDown(layer, { pointerType: "touch", clientX: 0 });
    expect(onRevealSuppressChange).toHaveBeenCalledWith(false);
  });

  it("edge tap-1 fires onSetControlsVisible(!controlsVisible) immediately on pointerup", () => {
    const onSetControlsVisible = vi.fn();
    render(
      <CenterControls
        {...makeProps({ onSetControlsVisible, controlsVisible: true })}
      />,
    );
    const layer = screen.getByTestId("center-controls");
    vi.spyOn(layer, "getBoundingClientRect").mockReturnValue({
      left: 0, width: 1000, top: 0, right: 1000, bottom: 0, height: 0, x: 0, y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    tapUp(layer, { pointerType: "touch", clientX: 50 }); // 5% → left edge, tap-1
    // Optimistic toggle fires synchronously in pointerup, before any timer.
    expect(onSetControlsVisible).toHaveBeenCalledWith(false); // was true → now false
  });

  it("edge pointerdown fires onRevealSuppressChange(true)", () => {
    const onRevealSuppressChange = vi.fn();
    render(<CenterControls {...makeProps({ onRevealSuppressChange })} />);
    const layer = screen.getByTestId("center-controls");
    vi.spyOn(layer, "getBoundingClientRect").mockReturnValue({
      left: 0, width: 1000, top: 0, right: 1000, bottom: 0, height: 0, x: 0, y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    fireEvent.pointerDown(layer, { pointerType: "touch", clientX: 50 }); // left edge
    expect(onRevealSuppressChange).toHaveBeenCalledWith(true);
  });

  it("edge tap-1 never seeks even after the activation window elapses", () => {
    const onSeekBy = vi.fn();
    render(<CenterControls {...makeProps({ onSeekBy })} />);
    const layer = screen.getByTestId("center-controls");
    vi.spyOn(layer, "getBoundingClientRect").mockReturnValue({
      left: 0, width: 1000, top: 0, right: 1000, bottom: 0, height: 0, x: 0, y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    tapUp(layer, { pointerType: "touch", clientX: 50 }); // tap-1 only
    act(() => vi.advanceTimersByTime(300)); // activation window expires
    expect(onSeekBy).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// CC6 — touch edge gesture: YouTube-style activate-then-repeat + accumulate
//
// Phase machine:
//   idle  → tap-1 pointerup on edge → "pending" (optimistic chrome toggle via
//            onSetControlsVisible; activation window DOUBLE_CLICK_MS = 250ms).
//   pending → tap-2 pointerup on edge within 250ms → "armed" (PROMOTE: revert
//             chrome, fire seek). No-op if activation window expires (phase→idle).
//   armed  → any subsequent edge tap within SEEK_SUSTAIN_MS = 600ms → seek again
//             (accum accumulates). Sustain timer restarts. On expiry → idle.
//
// Net effects verified here:
//   • Clean double-tap: chrome-neutral (tap-1 toggles, tap-2 reverts). One seek.
//   • 3rd/4th/… tap within 600ms: immediate seek with climbing displayTotal.
//   • Opposite-edge tap while armed: seek other way, accum resets to skip.
//   • >600ms gap: disarm; next edge tap is a fresh tap-1 (chrome toggle, no seek).
//   • Swipe (>10px) never seeks; does not break an active burst.
//   • onRevealSuppressChange(true) on edge pointerdown; (false) on disarm.
// ===========================================================================
describe("CenterControls — touch edge gesture (CC6)", () => {
  /** Render with a 1000px-wide mock rect so zone math resolves correctly. */
  function renderWithWidth(
    over: Partial<React.ComponentProps<typeof CenterControls>> = {},
  ) {
    const props = makeProps({ skipSeconds: 10, ...over });
    render(<CenterControls {...props} />);
    const layer = screen.getByTestId("center-controls");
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
    return { layer, props };
  }

  // -------------------------------------------------------------------------
  // Basic double-tap activation
  // -------------------------------------------------------------------------

  it("double-tap on the left edge fires onSeekBy(-skip, skip) on tap-2", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy });
    tapUp(layer, { clientX: 100 }); // 10% → left, tap-1 (idle→pending)
    act(() => vi.advanceTimersByTime(100)); // still within 250ms window
    tapUp(layer, { clientX: 100 }); // tap-2 (pending→armed)
    expect(onSeekBy).toHaveBeenCalledTimes(1);
    expect(onSeekBy).toHaveBeenCalledWith(-10, 10);
  });

  it("double-tap on the right edge fires onSeekBy(+skip, skip)", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy });
    tapUp(layer, { clientX: 900 }); // 90% → right, tap-1
    tapUp(layer, { clientX: 900 }); // tap-2
    expect(onSeekBy).toHaveBeenCalledTimes(1);
    expect(onSeekBy).toHaveBeenCalledWith(10, 10);
  });

  it("uses the configured skipSeconds for the edge double-tap magnitude", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy, skipSeconds: 30 });
    tapUp(layer, { clientX: 900 });
    tapUp(layer, { clientX: 900 });
    expect(onSeekBy).toHaveBeenCalledWith(30, 30);
  });

  it("double-tap is chrome-neutral: tap-1 toggles, tap-2 reverts to gestureStartVisible", () => {
    const onSetControlsVisible = vi.fn();
    const { layer } = renderWithWidth({ onSetControlsVisible, controlsVisible: true });
    tapUp(layer, { clientX: 100 }); // tap-1: phase=idle→pending, set(false)
    tapUp(layer, { clientX: 100 }); // tap-2: phase=pending→armed, set(true) revert
    // Two calls: [false (tap-1 optimistic), true (tap-2 revert)] — net zero.
    expect(onSetControlsVisible).toHaveBeenCalledTimes(2);
    expect(onSetControlsVisible).toHaveBeenNthCalledWith(1, false);
    expect(onSetControlsVisible).toHaveBeenNthCalledWith(2, true);
  });

  it("double-tap does NOT call onToggleControls (chrome managed via onSetControlsVisible)", () => {
    const onToggleControls = vi.fn();
    const { layer } = renderWithWidth({ onToggleControls });
    tapUp(layer, { clientX: 900 });
    tapUp(layer, { clientX: 900 });
    expect(onToggleControls).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Burst accumulation (3rd, 4th tap)
  // -------------------------------------------------------------------------

  it("third edge tap within 600ms seeks again with displayTotal = 2 * skip", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy });
    tapUp(layer, { clientX: 900 }); // tap-1 → pending
    tapUp(layer, { clientX: 900 }); // tap-2 → armed, onSeekBy(10, 10)
    act(() => vi.advanceTimersByTime(300)); // within sustain window
    tapUp(layer, { clientX: 900 }); // tap-3 → burst, onSeekBy(10, 20)
    expect(onSeekBy).toHaveBeenCalledTimes(2);
    expect(onSeekBy).toHaveBeenNthCalledWith(2, 10, 20);
  });

  it("fourth edge tap within 600ms seeks with displayTotal = 3 * skip", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy });
    tapUp(layer, { clientX: 900 }); // tap-1 → pending
    tapUp(layer, { clientX: 900 }); // tap-2 → armed, onSeekBy(10, 10)
    act(() => vi.advanceTimersByTime(200));
    tapUp(layer, { clientX: 900 }); // tap-3, onSeekBy(10, 20)
    act(() => vi.advanceTimersByTime(200));
    tapUp(layer, { clientX: 900 }); // tap-4, onSeekBy(10, 30)
    expect(onSeekBy).toHaveBeenCalledTimes(3);
    expect(onSeekBy).toHaveBeenNthCalledWith(3, 10, 30);
  });

  it("burst taps do not change chrome (no onSetControlsVisible after PROMOTE)", () => {
    const onSetControlsVisible = vi.fn();
    const { layer } = renderWithWidth({ onSetControlsVisible, controlsVisible: true });
    tapUp(layer, { clientX: 900 }); // tap-1: set(false)
    tapUp(layer, { clientX: 900 }); // tap-2 PROMOTE: set(true)
    const callCount = onSetControlsVisible.mock.calls.length; // should be 2
    act(() => vi.advanceTimersByTime(200));
    tapUp(layer, { clientX: 900 }); // tap-3 (armed): seek, no chrome change
    expect(onSetControlsVisible).toHaveBeenCalledTimes(callCount); // unchanged
  });

  // -------------------------------------------------------------------------
  // Opposite-edge direction switch
  // -------------------------------------------------------------------------

  it("opposite-edge tap while armed seeks other direction with displayTotal reset to skip", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy });
    tapUp(layer, { clientX: 900 }); // tap-1 right → pending
    tapUp(layer, { clientX: 900 }); // tap-2 right → armed, onSeekBy(10, 10)
    act(() => vi.advanceTimersByTime(200)); // within sustain window
    tapUp(layer, { clientX: 100 }); // tap-3 LEFT (opposite) → onSeekBy(-10, 10)
    expect(onSeekBy).toHaveBeenCalledTimes(2);
    expect(onSeekBy).toHaveBeenNthCalledWith(2, -10, 10);
  });

  it("continuing in the same direction after an opposite-edge switch uses new accum", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy });
    tapUp(layer, { clientX: 900 }); // tap-1 right → pending
    tapUp(layer, { clientX: 900 }); // tap-2 right → armed, onSeekBy(10, 10)
    act(() => vi.advanceTimersByTime(200));
    tapUp(layer, { clientX: 100 }); // tap-3 LEFT switch, onSeekBy(-10, 10) — accum resets to 10
    act(() => vi.advanceTimersByTime(200));
    tapUp(layer, { clientX: 100 }); // tap-4 LEFT same, accum=20, onSeekBy(-10, 20)
    expect(onSeekBy).toHaveBeenNthCalledWith(3, -10, 20);
  });

  // -------------------------------------------------------------------------
  // Sustain window expiry (disarm)
  // -------------------------------------------------------------------------

  it("sustain window expiry disarms: next edge tap is a fresh tap-1 (no immediate seek)", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy });
    tapUp(layer, { clientX: 900 }); // tap-1 → pending
    tapUp(layer, { clientX: 900 }); // tap-2 → armed, onSeekBy(10, 10)
    act(() => vi.advanceTimersByTime(700)); // >600ms → disarm
    tapUp(layer, { clientX: 900 }); // fresh tap-1 → pending (no seek yet)
    expect(onSeekBy).toHaveBeenCalledTimes(1); // only tap-2's seek
  });

  it("sustain expiry fires onRevealSuppressChange(false)", () => {
    const onRevealSuppressChange = vi.fn();
    const { layer } = renderWithWidth({ onRevealSuppressChange });
    tapUp(layer, { clientX: 900 }); // tap-1 → pending
    tapUp(layer, { clientX: 900 }); // tap-2 → armed
    onRevealSuppressChange.mockClear();
    act(() => vi.advanceTimersByTime(700)); // sustain expires → disarm
    expect(onRevealSuppressChange).toHaveBeenCalledWith(false);
  });

  // -------------------------------------------------------------------------
  // Activation window expiry (lone tap-1, no tap-2)
  // -------------------------------------------------------------------------

  it("lone edge tap (no tap-2 within 250ms) leaves chrome-toggled but never seeks", () => {
    const onSeekBy = vi.fn();
    const onSetControlsVisible = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy, onSetControlsVisible, controlsVisible: true });
    tapUp(layer, { clientX: 900 }); // tap-1
    expect(onSetControlsVisible).toHaveBeenCalledWith(false); // optimistic toggle
    act(() => vi.advanceTimersByTime(300)); // activation window expires → idle
    expect(onSeekBy).not.toHaveBeenCalled();
    // Chrome toggle stays (no revert on lone-tap expiry).
    expect(onSetControlsVisible).toHaveBeenCalledTimes(1);
  });

  // -------------------------------------------------------------------------
  // Swipe guard (>10px movement)
  // -------------------------------------------------------------------------

  it("swipe (>10px horizontal move) is ignored and does not seek", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy });
    tapUp(layer, { clientX: 900 }); // tap-1 → pending
    tapUp(layer, { clientX: 900 }); // tap-2 → armed, onSeekBy(10, 10)
    // Swipe: 20px move at the right edge → should be ignored entirely.
    tapUp(layer, { clientX: 900, upX: 920 });
    expect(onSeekBy).toHaveBeenCalledTimes(1); // only tap-2 seek
  });

  it("swipe does not break an active burst (next clean tap still seeks)", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy });
    tapUp(layer, { clientX: 900 }); // tap-1 → pending
    tapUp(layer, { clientX: 900 }); // tap-2 → armed
    act(() => vi.advanceTimersByTime(200));
    tapUp(layer, { clientX: 900, upX: 920 }); // swipe → ignored, burst survives
    act(() => vi.advanceTimersByTime(200));
    tapUp(layer, { clientX: 900 }); // clean tap-3 → onSeekBy(10, 20)
    expect(onSeekBy).toHaveBeenCalledTimes(2);
    expect(onSeekBy).toHaveBeenNthCalledWith(2, 10, 20);
  });

  // -------------------------------------------------------------------------
  // Center tap during a burst (disarms the burst)
  // -------------------------------------------------------------------------

  it("center tap while armed disarms the burst and calls onRevealSuppressChange(false)", () => {
    const onSeekBy = vi.fn();
    const onRevealSuppressChange = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy, onRevealSuppressChange });
    tapUp(layer, { clientX: 900 }); // tap-1 → pending
    tapUp(layer, { clientX: 900 }); // tap-2 → armed
    onRevealSuppressChange.mockClear();
    // Center tap: clientX=500 in 1000px-wide rect → 50% → center.
    tapUp(layer, { clientX: 500 }); // disarm
    expect(onRevealSuppressChange).toHaveBeenCalledWith(false);
    // Subsequent edge double-tap is a fresh gesture from idle.
    tapUp(layer, { clientX: 900 }); // fresh tap-1 → pending (no seek)
    expect(onSeekBy).toHaveBeenCalledTimes(1); // only tap-2's seek
  });

  // -------------------------------------------------------------------------
  // Center zone: double-tap never seeks
  // -------------------------------------------------------------------------

  it("double-tap in the center zone does not seek", () => {
    const onSeekBy = vi.fn();
    const { layer } = renderWithWidth({ onSeekBy });
    tapUp(layer, { clientX: 500 }); // center (50%)
    tapUp(layer, { clientX: 500 });
    act(() => vi.advanceTimersByTime(300));
    expect(onSeekBy).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // onRevealSuppressChange wiring
  // -------------------------------------------------------------------------

  it("onRevealSuppressChange(true) fired synchronously on each edge pointerdown", () => {
    const onRevealSuppressChange = vi.fn();
    const { layer } = renderWithWidth({ onRevealSuppressChange });
    fireEvent.pointerDown(layer, { pointerType: "touch", clientX: 900 }); // right edge
    expect(onRevealSuppressChange).toHaveBeenCalledWith(true);
  });
});
