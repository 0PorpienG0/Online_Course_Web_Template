// @vitest-environment jsdom
//
// Lane D — ControlBar component tests.
//
// Strategy: render with fully-mocked state/controls/fullscreen; assert on
// rendered buttons, labels, and callback invocations. The Scrubber is
// rendered inside ControlBar but its video-event behaviour is already covered
// by scrubber.test.tsx — here we only verify integration (passed through).
//
// Test plan:
//   CB1 — Play/Pause button: label + disabled + click.
//   CB2 — Mute button: icon label and click.
//   CB3 — Volume slider: label, value, onChange.
//   CB4 — Speed control: pill label, popover closed initially,
//          open on click, 5 options with aria-pressed, select calls callback.
//   CB5 — Fullscreen button: label and click.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import React from "react";
import { ControlBar } from "./control-bar";
import type { PlayerControlsState, PlayerControls } from "./use-player-controls";
import type { UseFullscreenResult } from "./use-fullscreen";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildVideoRef(): React.RefObject<HTMLVideoElement | null> {
  const video = document.createElement("video");
  Object.defineProperty(video, "duration", { configurable: true, get: () => 120 });
  Object.defineProperty(video, "currentTime", { configurable: true, writable: true, value: 0 });
  Object.defineProperty(video, "buffered", {
    configurable: true,
    get: () => ({ length: 0, start: () => 0, end: () => 0 }),
  });
  return { current: video };
}

function buildState(overrides: Partial<PlayerControlsState> = {}): PlayerControlsState {
  return {
    isPlaying: false,
    duration: 120,
    volume: 0.8,
    muted: false,
    isBuffering: false,
    ...overrides,
  };
}

function buildControls(overrides: Partial<PlayerControls> = {}): PlayerControls {
  return {
    togglePlay: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    seek: vi.fn(),
    seekBy: vi.fn(),
    setVolume: vi.fn(),
    toggleMute: vi.fn(),
    ...overrides,
  };
}

function buildFullscreen(overrides: Partial<UseFullscreenResult> = {}): UseFullscreenResult {
  return {
    isFullscreen: false,
    mode: "pseudo",
    toggle: vi.fn(),
    exit: vi.fn(),
    ...overrides,
  };
}

function renderBar(opts: {
  state?: Partial<PlayerControlsState>;
  controls?: Partial<PlayerControls>;
  fullscreen?: Partial<UseFullscreenResult>;
  canPlay?: boolean;
  playbackRate?: number;
  onPlaybackRateChange?: (rate: number) => void;
} = {}) {
  const controls = buildControls(opts.controls);
  const fullscreen = buildFullscreen(opts.fullscreen);
  const state = buildState(opts.state);
  const canPlay = opts.canPlay ?? true;
  const playbackRate = opts.playbackRate ?? 1;
  const onPlaybackRateChange = opts.onPlaybackRateChange ?? vi.fn();
  const videoRef = buildVideoRef();

  const { rerender, ...rest } = render(
    <ControlBar
      videoRef={videoRef}
      state={state}
      controls={controls}
      fullscreen={fullscreen}
      canPlay={canPlay}
      playbackRate={playbackRate}
      onPlaybackRateChange={onPlaybackRateChange}
    />,
  );

  return { controls, fullscreen, state, rerender, onPlaybackRateChange, ...rest };
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  // Ensure no fake timers — real events only.
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ===========================================================================
// CB1 — Play/Pause button
// ===========================================================================

describe("ControlBar — play/pause button (CB1)", () => {
  it("has aria-label='Play' when not playing", () => {
    renderBar({ state: { isPlaying: false } });
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
  });

  it("is disabled when canPlay is false", () => {
    renderBar({ canPlay: false, state: { isPlaying: false } });
    expect(screen.getByRole("button", { name: "Play" })).toBeDisabled();
  });

  it("is enabled when canPlay is true and not playing", () => {
    renderBar({ canPlay: true, state: { isPlaying: false } });
    expect(screen.getByRole("button", { name: "Play" })).not.toBeDisabled();
  });

  it("calls togglePlay when clicked (not playing)", () => {
    const togglePlay = vi.fn();
    renderBar({ controls: { togglePlay }, canPlay: true, state: { isPlaying: false } });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(togglePlay).toHaveBeenCalledTimes(1);
  });

  it("has aria-label='Pause' when playing", () => {
    renderBar({ state: { isPlaying: true } });
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  it("calls togglePlay when clicked while playing", () => {
    const togglePlay = vi.fn();
    renderBar({ controls: { togglePlay }, canPlay: true, state: { isPlaying: true } });
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(togglePlay).toHaveBeenCalledTimes(1);
  });

  // Critical: an existing test suite finds the button by /play/i — must not be
  // labelled "Play/Pause".
  it("aria-label is exactly 'Play' while paused (not 'Play/Pause')", () => {
    renderBar({ state: { isPlaying: false } });
    // getByRole with exact name "Play" would fail if labeled "Play/Pause".
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play/Pause" })).toBeNull();
  });
});

// ===========================================================================
// CB2 — Mute button
// ===========================================================================

describe("ControlBar — mute button (CB2)", () => {
  it("has aria-label='Mute' when not muted and volume > 0", () => {
    renderBar({ state: { muted: false, volume: 0.8 } });
    expect(screen.getByRole("button", { name: "Mute" })).toBeInTheDocument();
  });

  it("has aria-label='Unmute' when muted", () => {
    renderBar({ state: { muted: true, volume: 0.8 } });
    expect(screen.getByRole("button", { name: "Unmute" })).toBeInTheDocument();
  });

  it("has aria-label='Unmute' when volume is 0 (even if not muted)", () => {
    renderBar({ state: { muted: false, volume: 0 } });
    expect(screen.getByRole("button", { name: "Unmute" })).toBeInTheDocument();
  });

  it("calls toggleMute when clicked", () => {
    const toggleMute = vi.fn();
    renderBar({ controls: { toggleMute }, state: { muted: false, volume: 0.8 } });
    fireEvent.click(screen.getByRole("button", { name: "Mute" }));
    expect(toggleMute).toHaveBeenCalledTimes(1);
  });

  it("calls toggleMute when clicked while muted", () => {
    const toggleMute = vi.fn();
    renderBar({ controls: { toggleMute }, state: { muted: true, volume: 0.8 } });
    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));
    expect(toggleMute).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// CB3 — Volume slider
// ===========================================================================

describe("ControlBar — volume slider (CB3)", () => {
  it("renders a range input with aria-label='Volume'", () => {
    renderBar();
    expect(screen.getByRole("slider", { name: "Volume" })).toBeInTheDocument();
  });

  it("value reflects state.volume when not muted", () => {
    renderBar({ state: { muted: false, volume: 0.6 } });
    const slider = screen.getByRole("slider", { name: "Volume" }) as HTMLInputElement;
    expect(Number(slider.value)).toBeCloseTo(0.6);
  });

  it("value is 0 when state.muted is true", () => {
    renderBar({ state: { muted: true, volume: 0.8 } });
    const slider = screen.getByRole("slider", { name: "Volume" }) as HTMLInputElement;
    expect(Number(slider.value)).toBe(0);
  });

  it("calls setVolume with numeric value on change", () => {
    const setVolume = vi.fn();
    renderBar({ controls: { setVolume }, state: { muted: false, volume: 0.5 } });
    const slider = screen.getByRole("slider", { name: "Volume" });
    fireEvent.change(slider, { target: { value: "0.3" } });
    expect(setVolume).toHaveBeenCalledTimes(1);
    expect(setVolume).toHaveBeenCalledWith(0.3);
  });

  it("has min=0, max=1, step=0.05", () => {
    renderBar();
    const slider = screen.getByRole("slider", { name: "Volume" }) as HTMLInputElement;
    expect(slider.min).toBe("0");
    expect(slider.max).toBe("1");
    expect(slider.step).toBe("0.05");
  });
});

// ===========================================================================
// CB4 — Speed control
// ===========================================================================

describe("ControlBar — speed control (CB4)", () => {
  it("shows a pill button with the current rate label (e.g. '1×')", () => {
    renderBar({ playbackRate: 1 });
    expect(screen.getByRole("button", { name: /^speed$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^speed$/i }).textContent).toContain("1×");
  });

  it("shows '1.5×' when playbackRate is 1.5", () => {
    renderBar({ playbackRate: 1.5 });
    const pill = screen.getByRole("button", { name: /^speed$/i });
    expect(pill.textContent).toContain("1.5×");
  });

  it("popover is closed initially (speed option buttons not visible)", () => {
    renderBar({ playbackRate: 1 });
    expect(screen.queryByRole("button", { name: "Set speed to 0.5" })).toBeNull();
  });

  it("opens the popover when the pill is clicked", () => {
    renderBar({ playbackRate: 1 });
    fireEvent.click(screen.getByRole("button", { name: /^speed$/i }));
    expect(screen.getByRole("button", { name: "Set speed to 0.5" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set speed to 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set speed to 1.25" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set speed to 1.5" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set speed to 2" })).toBeInTheDocument();
  });

  it("marks the current rate option as aria-pressed=true", () => {
    renderBar({ playbackRate: 1.25 });
    fireEvent.click(screen.getByRole("button", { name: /^speed$/i }));

    const pressed125 = screen.getByRole("button", { name: "Set speed to 1.25" });
    expect(pressed125).toHaveAttribute("aria-pressed", "true");

    const pressed1 = screen.getByRole("button", { name: "Set speed to 1" });
    expect(pressed1).toHaveAttribute("aria-pressed", "false");
  });

  it("calls onPlaybackRateChange and closes the popover when an option is selected", () => {
    const onPlaybackRateChange = vi.fn();
    renderBar({ playbackRate: 1, onPlaybackRateChange });

    // Open.
    fireEvent.click(screen.getByRole("button", { name: /^speed$/i }));
    expect(screen.getByRole("button", { name: "Set speed to 1.5" })).toBeInTheDocument();

    // Select 1.5.
    fireEvent.click(screen.getByRole("button", { name: "Set speed to 1.5" }));

    expect(onPlaybackRateChange).toHaveBeenCalledTimes(1);
    expect(onPlaybackRateChange).toHaveBeenCalledWith(1.5);

    // Popover should be closed.
    expect(screen.queryByRole("button", { name: "Set speed to 1.5" })).toBeNull();
  });

  it("closes the popover when clicking the pill a second time", () => {
    renderBar({ playbackRate: 1 });

    fireEvent.click(screen.getByRole("button", { name: /^speed$/i }));
    expect(screen.getByRole("button", { name: "Set speed to 1" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^speed$/i }));
    expect(screen.queryByRole("button", { name: "Set speed to 1" })).toBeNull();
  });
});

// ===========================================================================
// CB5 — Fullscreen button
// ===========================================================================

describe("ControlBar — fullscreen button (CB5)", () => {
  it("has aria-label='Enter fullscreen' when not in fullscreen", () => {
    renderBar({ fullscreen: { isFullscreen: false } });
    expect(screen.getByRole("button", { name: "Enter fullscreen" })).toBeInTheDocument();
  });

  it("has aria-label='Exit fullscreen' when in fullscreen", () => {
    renderBar({ fullscreen: { isFullscreen: true } });
    expect(screen.getByRole("button", { name: "Exit fullscreen" })).toBeInTheDocument();
  });

  it("calls fullscreen.toggle when clicked (not fullscreen)", () => {
    const toggle = vi.fn();
    renderBar({ fullscreen: { isFullscreen: false, toggle } });
    fireEvent.click(screen.getByRole("button", { name: "Enter fullscreen" }));
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it("calls fullscreen.toggle when clicked (in fullscreen)", () => {
    const toggle = vi.fn();
    renderBar({ fullscreen: { isFullscreen: true, toggle } });
    fireEvent.click(screen.getByRole("button", { name: "Exit fullscreen" }));
    expect(toggle).toHaveBeenCalledTimes(1);
  });
});
