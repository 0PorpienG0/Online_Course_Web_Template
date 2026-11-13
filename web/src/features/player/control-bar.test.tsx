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
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import React from "react";
import { ControlBar, type QualityLevel } from "./control-bar";
import type { PlayerControlsState, PlayerControls } from "./use-player-controls";
import type { UseFullscreenResult } from "./use-fullscreen";
import type { ThumbnailFrame } from "./thumbnail-frame";
import type { NormalizedChapter } from "./chapters";
import { isIOS } from "@/shared/utils/is-ios";
import { WATCH_COPY } from "./watch-copy";

// ---------------------------------------------------------------------------
// Mock: isIOS (H3 — hides the graduated volume slider on iOS; Mute stays).
// Default false so all pre-existing tests keep exercising the non-iOS path.
// ---------------------------------------------------------------------------
vi.mock("@/shared/utils/is-ios", () => ({ isIOS: vi.fn(() => false) }));

// ---------------------------------------------------------------------------
// Mock: next/navigation's useSearchParams — ControlBar reads `?sheetVariant=`
// directly from it (rather than a threaded prop) to switch the panel-surface
// variant (panel-surface.ts). Follows the same vi.mock("next/navigation", …)
// pattern app-sidebar.test.tsx already uses for usePathname. Mutable module-
// level string so individual tests can set the query before rendering;
// resets to "" (no params → resolveSheetVariant falls back to "v1") in
// afterEach so tests don't leak state into each other.
// ---------------------------------------------------------------------------
let mockSearchParamsString = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockSearchParamsString),
}));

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
    attemptAutoplay: vi.fn(() => Promise.resolve("played" as const)),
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
  isTouch?: boolean;
  /** Narrow-viewport flag (matchMedia max-width:768px). Defaults true so the
   * existing touch tests keep exercising the sheet path. */
  viewportNarrow?: boolean;
  onSkip?: (seconds: number) => void;
  skipSeconds?: number;
  onSkipSecondsChange?: (seconds: number) => void;
  fullscreen?: Partial<UseFullscreenResult>;
  canPlay?: boolean;
  playbackRate?: number;
  onPlaybackRateChange?: (rate: number) => void;
  qualityLevels?: QualityLevel[];
  currentQuality?: number;
  onQualityChange?: (level: number) => void;
  activeQuality?: number;
  onMenuOpenChange?: (open: boolean) => void;
  /** Passed straight through to <Scrubber> for CB13 wiring assertion. */
  thumbnailFor?: (time: number) => ThumbnailFrame | null;
  /** Passed straight through to <Scrubber> alongside thumbnailFor. */
  prefetchUrlsFor?: (time: number) => string[];
  /** Passed straight through to <Scrubber> for the CB14 scrubbing-signal assertion. */
  onScrubbingChange?: (scrubbing: boolean) => void;
  /** Normalized chapters for the chapter widget (CB18). */
  chapters?: NormalizedChapter[];
  /** Active chapter index for the chapter widget (CB18). Default -1. */
  currentChapterIndex?: number;
  /** Called when a chapter row is clicked (CB18). */
  onSeekToChapter?: (start: number) => void;
  /** Called when the previous-chapter chevron is clicked (CB18). */
  onPrevChapter?: () => void;
  /** Called when the next-chapter chevron is clicked (CB18). */
  onNextChapter?: () => void;
} = {}) {
  const controls = buildControls(opts.controls);
  const isTouch = opts.isTouch ?? false;
  const viewportNarrow = opts.viewportNarrow ?? true;
  const onSkip = opts.onSkip ?? vi.fn();
  const skipSeconds = opts.skipSeconds ?? 10;
  const onSkipSecondsChange = opts.onSkipSecondsChange ?? vi.fn();
  const fullscreen = buildFullscreen(opts.fullscreen);
  const state = buildState(opts.state);
  const canPlay = opts.canPlay ?? true;
  const playbackRate = opts.playbackRate ?? 1;
  const onPlaybackRateChange = opts.onPlaybackRateChange ?? vi.fn();
  const qualityLevels = opts.qualityLevels ?? [];
  const currentQuality = opts.currentQuality ?? -1;
  const onQualityChange = opts.onQualityChange ?? vi.fn();
  const activeQuality = opts.activeQuality ?? -1;
  const onMenuOpenChange = opts.onMenuOpenChange;
  const thumbnailFor = opts.thumbnailFor;
  const prefetchUrlsFor = opts.prefetchUrlsFor;
  const onScrubbingChange = opts.onScrubbingChange;
  const onSeekToChapter = opts.onSeekToChapter;
  const onPrevChapter = opts.onPrevChapter;
  const onNextChapter = opts.onNextChapter;
  const videoRef = buildVideoRef();

  const { rerender, ...rest } = render(
    <ControlBar
      videoRef={videoRef}
      state={state}
      controls={controls}
      isTouch={isTouch}
      viewportNarrow={viewportNarrow}
      onSkip={onSkip}
      skipSeconds={skipSeconds}
      onSkipSecondsChange={onSkipSecondsChange}
      fullscreen={fullscreen}
      canPlay={canPlay}
      playbackRate={playbackRate}
      onPlaybackRateChange={onPlaybackRateChange}
      qualityLevels={qualityLevels}
      currentQuality={currentQuality}
      onQualityChange={onQualityChange}
      activeQuality={activeQuality}
      onMenuOpenChange={onMenuOpenChange}
      thumbnailFor={thumbnailFor}
      prefetchUrlsFor={prefetchUrlsFor}
      onScrubbingChange={onScrubbingChange}
      chapters={opts.chapters}
      currentChapterIndex={opts.currentChapterIndex}
      onSeekToChapter={onSeekToChapter}
      onPrevChapter={onPrevChapter}
      onNextChapter={onNextChapter}
    />,
  );

  return {
    controls,
    onSkip,
    onSkipSecondsChange,
    fullscreen,
    state,
    rerender,
    onPlaybackRateChange,
    onQualityChange,
    videoRef,
    ...rest,
  };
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
  // Reset the mocked search-params string so a variant set by one test never
  // leaks into the next (default resolves to "v1" — see the mock above).
  mockSearchParamsString = "";
});

// ===========================================================================
// CB1 — Play/Pause button
// ===========================================================================

describe("ControlBar — play/pause button (CB1)", () => {
  it("has aria-label='Play' when not playing", () => {
    renderBar({ state: { isPlaying: false } });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.play })).toBeInTheDocument();
  });

  it("is disabled when canPlay is false", () => {
    renderBar({ canPlay: false, state: { isPlaying: false } });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.play })).toBeDisabled();
  });

  it("is enabled when canPlay is true and not playing", () => {
    renderBar({ canPlay: true, state: { isPlaying: false } });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.play })).not.toBeDisabled();
  });

  it("calls togglePlay when clicked (not playing)", () => {
    const togglePlay = vi.fn();
    renderBar({ controls: { togglePlay }, canPlay: true, state: { isPlaying: false } });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.play }));
    expect(togglePlay).toHaveBeenCalledTimes(1);
  });

  it("has aria-label='Pause' when playing", () => {
    renderBar({ state: { isPlaying: true } });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.pause })).toBeInTheDocument();
  });

  it("calls togglePlay when clicked while playing", () => {
    const togglePlay = vi.fn();
    renderBar({ controls: { togglePlay }, canPlay: true, state: { isPlaying: true } });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.pause }));
    expect(togglePlay).toHaveBeenCalledTimes(1);
  });

  // Critical: an existing test suite finds the button by its exact play label
  // — must not be labelled a combined "play/pause" string.
  it("aria-label is exactly the play label while paused (not a combined 'play/pause' label)", () => {
    renderBar({ state: { isPlaying: false } });
    // getByRole with the exact play name would fail if labeled a combined string.
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.play })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "เล่น/หยุดชั่วคราว" })).toBeNull();
  });
});

// ===========================================================================
// CB2 — Mute button
// ===========================================================================

describe("ControlBar — mute button (CB2)", () => {
  it("has aria-label='Mute' when not muted and volume > 0", () => {
    renderBar({ state: { muted: false, volume: 0.8 } });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.mute })).toBeInTheDocument();
  });

  it("has aria-label='Unmute' when muted", () => {
    renderBar({ state: { muted: true, volume: 0.8 } });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.unmute })).toBeInTheDocument();
  });

  it("has aria-label='Unmute' when volume is 0 (even if not muted)", () => {
    renderBar({ state: { muted: false, volume: 0 } });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.unmute })).toBeInTheDocument();
  });

  it("calls toggleMute when clicked", () => {
    const toggleMute = vi.fn();
    renderBar({ controls: { toggleMute }, state: { muted: false, volume: 0.8 } });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.mute }));
    expect(toggleMute).toHaveBeenCalledTimes(1);
  });

  it("calls toggleMute when clicked while muted", () => {
    const toggleMute = vi.fn();
    renderBar({ controls: { toggleMute }, state: { muted: true, volume: 0.8 } });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.unmute }));
    expect(toggleMute).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// CB3 — Volume slider
// ===========================================================================

describe("ControlBar — volume slider (CB3)", () => {
  it("renders a range input with aria-label='Volume'", () => {
    renderBar();
    expect(screen.getByRole("slider", { name: WATCH_COPY.controlBar.volume })).toBeInTheDocument();
  });

  it("value reflects state.volume when not muted", () => {
    renderBar({ state: { muted: false, volume: 0.6 } });
    const slider = screen.getByRole("slider", { name: WATCH_COPY.controlBar.volume }) as HTMLInputElement;
    expect(Number(slider.value)).toBeCloseTo(0.6);
  });

  it("value is 0 when state.muted is true", () => {
    renderBar({ state: { muted: true, volume: 0.8 } });
    const slider = screen.getByRole("slider", { name: WATCH_COPY.controlBar.volume }) as HTMLInputElement;
    expect(Number(slider.value)).toBe(0);
  });

  it("calls setVolume with numeric value on change", () => {
    const setVolume = vi.fn();
    renderBar({ controls: { setVolume }, state: { muted: false, volume: 0.5 } });
    const slider = screen.getByRole("slider", { name: WATCH_COPY.controlBar.volume });
    fireEvent.change(slider, { target: { value: "0.3" } });
    expect(setVolume).toHaveBeenCalledTimes(1);
    expect(setVolume).toHaveBeenCalledWith(0.3);
  });

  it("has min=0, max=1, step=0.05", () => {
    renderBar();
    const slider = screen.getByRole("slider", { name: WATCH_COPY.controlBar.volume }) as HTMLInputElement;
    expect(slider.min).toBe("0");
    expect(slider.max).toBe("1");
    expect(slider.step).toBe("0.05");
  });
});

// ===========================================================================
// CB4 — Speed control
// ===========================================================================

describe("ControlBar — speed control (CB4)", () => {
  // The rich speed panel is a SINGLE anchored popover at all widths (the mobile
  // bottom-sheet was removed — D9). The assertions below tolerate a count of one
  // (`getAll(...).length >= 1` / `[0]`); they remain valid with the single copy.
  function openPanel() {
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
  }

  it("shows a pill button with the current rate label (e.g. '1×')", () => {
    renderBar({ playbackRate: 1 });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }).textContent).toContain("1×");
  });

  it("shows '1.5×' when playbackRate is 1.5", () => {
    renderBar({ playbackRate: 1.5 });
    const pill = screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label });
    expect(pill.textContent).toContain("1.5×");
  });

  it("panel is closed initially (the speed slider is not rendered)", () => {
    renderBar({ playbackRate: 1 });
    expect(screen.queryAllByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: `${WATCH_COPY.controlBar.speed.setToPrefix} 1.25` })).toBeNull();
  });

  it("opens the rich panel (slider + preset chips) when the pill is clicked", () => {
    renderBar({ playbackRate: 1 });
    openPanel();
    // Slider present (one per responsive container).
    expect(
      screen.getAllByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel }).length,
    ).toBeGreaterThanOrEqual(1);
    // The five preset chips — and crucially NOT the removed 0.5 option.
    for (const value of ["1", "1.25", "1.5", "2", "3"]) {
      expect(
        screen.getAllByRole("button", { name: `${WATCH_COPY.controlBar.speed.setToPrefix} ${value}` }).length,
      ).toBeGreaterThanOrEqual(1);
    }
    expect(screen.queryByRole("button", { name: `${WATCH_COPY.controlBar.speed.setToPrefix} 0.5` })).toBeNull();
  });

  it("renders the rate readout with two decimals", () => {
    renderBar({ playbackRate: 1.5 });
    openPanel();
    expect(screen.getAllByText("1.50x").length).toBeGreaterThanOrEqual(1);
  });

  it("shows the 'Normal' caption only at 1.0×", () => {
    renderBar({ playbackRate: 1 });
    openPanel();
    expect(screen.getAllByText(WATCH_COPY.controlBar.speed.normal).length).toBeGreaterThanOrEqual(1);

    cleanup();
    renderBar({ playbackRate: 1.5 });
    openPanel();
    expect(screen.queryByText(WATCH_COPY.controlBar.speed.normal)).toBeNull();
  });

  it("marks only the exactly-matching preset chip as aria-pressed", () => {
    renderBar({ playbackRate: 1.25 });
    openPanel();
    for (const chip of screen.getAllByRole("button", { name: `${WATCH_COPY.controlBar.speed.setToPrefix} 1.25` })) {
      expect(chip).toHaveAttribute("aria-pressed", "true");
    }
    for (const chip of screen.getAllByRole("button", { name: `${WATCH_COPY.controlBar.speed.setToPrefix} 1` })) {
      expect(chip).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("highlights no chip when the rate is a non-preset value", () => {
    renderBar({ playbackRate: 1.35 });
    openPanel();
    const pressed = screen
      .getAllByRole("button", {
        name: new RegExp(`^${WATCH_COPY.controlBar.speed.setToPrefix} `),
      })
      .filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed).toHaveLength(0);
  });

  it("calls onPlaybackRateChange with the preset and closes the panel", () => {
    const onPlaybackRateChange = vi.fn();
    renderBar({ playbackRate: 1, onPlaybackRateChange });
    openPanel();

    fireEvent.click(screen.getAllByRole("button", { name: `${WATCH_COPY.controlBar.speed.setToPrefix} 1.5` })[0]);

    expect(onPlaybackRateChange).toHaveBeenCalledTimes(1);
    expect(onPlaybackRateChange).toHaveBeenCalledWith(1.5);
    expect(screen.queryByRole("button", { name: `${WATCH_COPY.controlBar.speed.setToPrefix} 1.5` })).toBeNull();
  });

  it("calls onPlaybackRateChange when the slider is dragged", () => {
    const onPlaybackRateChange = vi.fn();
    renderBar({ playbackRate: 1, onPlaybackRateChange });
    openPanel();

    const slider = screen.getAllByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel })[0];
    fireEvent.change(slider, { target: { value: "1.35" } });
    expect(onPlaybackRateChange).toHaveBeenCalledWith(1.35);
  });

  // The −/+ steppers were dropped in the "hairline glass" redesign
  // (slider handles fine adjustment); no stepper buttons to test.

  it("closes the panel when clicking the pill a second time", () => {
    renderBar({ playbackRate: 1 });
    openPanel();
    expect(
      screen.getAllByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel }).length,
    ).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    expect(screen.queryAllByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel })).toHaveLength(0);
  });
});

// ===========================================================================
// CB5 — Fullscreen button
// ===========================================================================

describe("ControlBar — fullscreen button (CB5)", () => {
  it("has aria-label='Enter fullscreen' when not in fullscreen", () => {
    renderBar({ fullscreen: { isFullscreen: false } });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.enterFullscreen })).toBeInTheDocument();
  });

  it("has aria-label='Exit fullscreen' when in fullscreen", () => {
    renderBar({ fullscreen: { isFullscreen: true } });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.exitFullscreen })).toBeInTheDocument();
  });

  it("calls fullscreen.toggle when clicked (not fullscreen)", () => {
    const toggle = vi.fn();
    renderBar({ fullscreen: { isFullscreen: false, toggle } });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.enterFullscreen }));
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it("calls fullscreen.toggle when clicked (in fullscreen)", () => {
    const toggle = vi.fn();
    renderBar({ fullscreen: { isFullscreen: true, toggle } });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.exitFullscreen }));
    expect(toggle).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// CB6 — Transport order (play · back · forward) + skip routing
// ===========================================================================

describe("ControlBar — transport order (CB6)", () => {
  it("renders play before back before forward", () => {
    renderBar({ state: { isPlaying: false } });
    const labels = screen
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    const playIdx = labels.indexOf(WATCH_COPY.controlBar.play);
    const backIdx = labels.indexOf(`${WATCH_COPY.controlBar.backPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}`);
    const fwdIdx = labels.indexOf(`${WATCH_COPY.controlBar.forwardPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}`);
    expect(playIdx).toBeGreaterThanOrEqual(0);
    expect(playIdx).toBeLessThan(backIdx);
    expect(backIdx).toBeLessThan(fwdIdx);
  });

  it("Back routes through onSkip(-skipSeconds), not controls.seekBy (so the flash fires)", () => {
    const onSkip = vi.fn();
    const seekBy = vi.fn();
    renderBar({ onSkip, controls: { seekBy } });
    fireEvent.click(screen.getByRole("button", { name: `${WATCH_COPY.controlBar.backPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}` }));
    expect(onSkip).toHaveBeenCalledWith(-10);
    expect(seekBy).not.toHaveBeenCalled();
  });

  it("Forward routes through onSkip(skipSeconds)", () => {
    const onSkip = vi.fn();
    renderBar({ onSkip });
    fireEvent.click(screen.getByRole("button", { name: `${WATCH_COPY.controlBar.forwardPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}` }));
    expect(onSkip).toHaveBeenCalledWith(10);
  });

  it("button labels and skip magnitude reflect a custom skipSeconds", () => {
    const onSkip = vi.fn();
    renderBar({ onSkip, skipSeconds: 30 });
    fireEvent.click(screen.getByRole("button", { name: `${WATCH_COPY.controlBar.forwardPrefix} 30 ${WATCH_COPY.controlBar.secondsUnit}` }));
    expect(onSkip).toHaveBeenCalledWith(30);
  });
});

// ===========================================================================
// CB7 — No inline quality button (moved into the gear menu)
// ===========================================================================

describe("ControlBar — no inline quality button (CB7)", () => {
  it("does not render a standalone Quality button in the control row", () => {
    renderBar({ qualityLevels: [{ index: 0, height: 1080 }] });
    expect(screen.queryByRole("button", { name: WATCH_COPY.controlBar.settings.quality })).toBeNull();
  });
});

// ===========================================================================
// CB8 — Settings gear menu (submenus, no subtitles)
// ===========================================================================

describe("ControlBar — settings gear menu (CB8)", () => {
  function openSettings() {
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
  }

  it("root menu has no Subtitles/CC row", () => {
    renderBar();
    openSettings();
    expect(screen.queryByText(/subtitles/i)).toBeNull();
  });

  it("root menu shows Keyboard shortcuts but no Playback speed row", () => {
    renderBar();
    openSettings();
    expect(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts)).toBeInTheDocument();
    // Speed was removed from the gear menu — it now lives in the inline panel.
    expect(screen.queryByText(WATCH_COPY.controlBar.speed.playbackAriaLabel)).toBeNull();
  });
});

// ===========================================================================
// CB9 — Quality submenu
// ===========================================================================

describe("ControlBar — quality submenu (CB9)", () => {
  // Mirrors Bunny's master playlist: a 240p the manual menu must filter out,
  // plus the three allowlisted heights (360/720/1080).
  const LEVELS: QualityLevel[] = [
    { index: 0, height: 240 },
    { index: 1, height: 360 },
    { index: 2, height: 720 },
    { index: 3, height: 1080 },
  ];

  function openSettings() {
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
  }

  it("hides the Quality row when only one level exists", () => {
    renderBar({ qualityLevels: [{ index: 0, height: 1080 }] });
    openSettings();
    expect(screen.queryByText(WATCH_COPY.controlBar.settings.quality)).toBeNull();
  });

  it("hides the Quality row when no levels exist", () => {
    renderBar({ qualityLevels: [] });
    openSettings();
    expect(screen.queryByText(WATCH_COPY.controlBar.settings.quality)).toBeNull();
  });

  it("lists allowlisted resolutions ascending then Auto last (240p filtered out)", () => {
    renderBar({ qualityLevels: LEVELS, currentQuality: -1 });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.quality));
    const labels = screen
      .getAllByRole("menuitemradio")
      .map((el) => el.getAttribute("aria-label"));
    expect(labels).toEqual([
      `${WATCH_COPY.controlBar.settings.setToPrefix} 360p`,
      `${WATCH_COPY.controlBar.settings.setToPrefix} 720p`,
      `${WATCH_COPY.controlBar.settings.setToPrefix} 1080p`,
      WATCH_COPY.controlBar.settings.setToAuto,
    ]);
    // 240p comes from Bunny but must not appear in the manual chooser.
    expect(
      screen.queryByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setToPrefix} 240p` }),
    ).toBeNull();
  });

  it("marks Auto as checked when currentQuality is -1", () => {
    renderBar({ qualityLevels: LEVELS, currentQuality: -1 });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.quality));
    expect(
      screen.getByRole("menuitemradio", { name: WATCH_COPY.controlBar.settings.setToAuto }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("calls onQualityChange with the level index and closes the menu", () => {
    const onQualityChange = vi.fn();
    renderBar({ qualityLevels: LEVELS, currentQuality: -1, onQualityChange });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.quality));
    fireEvent.click(screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setToPrefix} 1080p` }));
    expect(onQualityChange).toHaveBeenCalledWith(3);
    expect(screen.queryByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setToPrefix} 1080p` })).toBeNull();
  });

  it("calls onQualityChange with -1 when Auto is selected", () => {
    const onQualityChange = vi.fn();
    renderBar({ qualityLevels: LEVELS, currentQuality: 2, onQualityChange });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.quality));
    fireEvent.click(screen.getByRole("menuitemradio", { name: WATCH_COPY.controlBar.settings.setToAuto }));
    expect(onQualityChange).toHaveBeenCalledWith(-1);
  });

  it("annotates the Auto row with the active resolution while on Auto", () => {
    // currentQuality -1 (Auto) + activeQuality 3 (1080p) => `${WATCH_COPY.controlBar.settings.auto} (1080p)`.
    renderBar({ qualityLevels: LEVELS, currentQuality: -1, activeQuality: 3 });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.quality));
    expect(screen.getByText(`${WATCH_COPY.controlBar.settings.auto} (1080p)`)).toBeInTheDocument();
  });

  it("keeps the Auto row plain when a fixed level is selected", () => {
    // On a fixed rendition the active height must NOT leak onto the Auto row.
    renderBar({ qualityLevels: LEVELS, currentQuality: 1, activeQuality: 1 });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.quality));
    expect(
      screen.getByRole("menuitemradio", { name: WATCH_COPY.controlBar.settings.setToAuto }),
    ).not.toHaveTextContent(`${WATCH_COPY.controlBar.settings.auto} (`);
  });

  it("falls back to plain Auto before the first level switch", () => {
    // activeQuality -1 (no switch yet) => plain "Auto" (a bare ✓ may follow).
    renderBar({ qualityLevels: LEVELS, currentQuality: -1, activeQuality: -1 });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.quality));
    expect(
      screen.getByRole("menuitemradio", { name: WATCH_COPY.controlBar.settings.setToAuto }),
    ).not.toHaveTextContent(`${WATCH_COPY.controlBar.settings.auto} (`);
  });
});

// ===========================================================================
// CB9b — Skip-interval submenu
// ===========================================================================

describe("ControlBar — skip-interval submenu (CB9b)", () => {
  function openSettings() {
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
  }

  it("root menu shows a Skip row reflecting the current interval", () => {
    renderBar({ skipSeconds: 15 });
    openSettings();
    expect(screen.getByText(WATCH_COPY.controlBar.settings.skip)).toBeInTheDocument();
    expect(screen.getByText(`15 ${WATCH_COPY.controlBar.secondsUnit} ›`)).toBeInTheDocument();
  });

  it("Skip row is present even with a single-level (no Quality) stream", () => {
    renderBar({ qualityLevels: [{ index: 0, height: 1080 }] });
    openSettings();
    expect(screen.queryByText(WATCH_COPY.controlBar.settings.quality)).toBeNull();
    expect(screen.getByText(WATCH_COPY.controlBar.settings.skip)).toBeInTheDocument();
  });

  it("lists 5/10/15/30s options and marks the current one checked", () => {
    renderBar({ skipSeconds: 10 });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.skip));
    const labels = screen
      .getAllByRole("menuitemradio")
      .map((el) => el.getAttribute("aria-label"));
    expect(labels).toEqual([
      `${WATCH_COPY.controlBar.settings.setSkipToPrefix} 5 ${WATCH_COPY.controlBar.secondsUnit}`,
      `${WATCH_COPY.controlBar.settings.setSkipToPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}`,
      `${WATCH_COPY.controlBar.settings.setSkipToPrefix} 15 ${WATCH_COPY.controlBar.secondsUnit}`,
      `${WATCH_COPY.controlBar.settings.setSkipToPrefix} 30 ${WATCH_COPY.controlBar.secondsUnit}`,
    ]);
    expect(
      screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setSkipToPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}` }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("calls onSkipSecondsChange with the chosen value and closes the menu", () => {
    const onSkipSecondsChange = vi.fn();
    renderBar({ skipSeconds: 5, onSkipSecondsChange });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.skip));
    fireEvent.click(
      screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setSkipToPrefix} 30 ${WATCH_COPY.controlBar.secondsUnit}` }),
    );
    expect(onSkipSecondsChange).toHaveBeenCalledWith(30);
    expect(
      screen.queryByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setSkipToPrefix} 30 ${WATCH_COPY.controlBar.secondsUnit}` }),
    ).toBeNull();
  });
});

// ===========================================================================
// CB10 — Menu dismissal (pointerdown / Escape)
//
// Regression guard for the bug where drilling into a sub-panel closed the whole
// gear menu: the outside-click detector listened on `click`, but tapping a root
// row unmounts that row, so by the time the click reached document the target
// was detached and contains() returned false → the menu closed. The fix detects
// outside interactions on `pointerdown` (before the row's onClick re-renders).
// These tests assert the pointerdown-based dismissal directly; the existing
// CB8/CB9 navigation tests assert that clicking a row reaches its sub-panel.
// ===========================================================================

describe("ControlBar — menu dismissal (CB10)", () => {
  const LEVELS: QualityLevel[] = [
    { index: 0, height: 480 },
    { index: 1, height: 1080 },
  ];

  function openSettings() {
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
  }

  it("gear menu closes on an outside pointerdown", () => {
    renderBar();
    openSettings();
    expect(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts)).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText(WATCH_COPY.controlBar.settings.keyboardShortcuts)).toBeNull();
  });

  it("gear menu stays open on a pointerdown inside the menu", () => {
    renderBar();
    openSettings();
    fireEvent.pointerDown(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts));
    expect(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts)).toBeInTheDocument();
  });

  it("gear menu closes on Escape", () => {
    renderBar();
    openSettings();
    expect(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts)).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText(WATCH_COPY.controlBar.settings.keyboardShortcuts)).toBeNull();
  });

  it("drilling into a sub-panel (pointerdown then click) keeps the menu open", () => {
    // Mirrors the real browser order: pointerdown lands while the row is still
    // mounted, then the click navigates. The menu must survive and show the
    // sub-panel rather than dismissing.
    renderBar({ qualityLevels: LEVELS });
    openSettings();
    const quality = screen.getByText(WATCH_COPY.controlBar.settings.quality);
    fireEvent.pointerDown(quality);
    fireEvent.click(quality);
    expect(
      screen.getByRole("menuitemradio", { name: WATCH_COPY.controlBar.settings.setToAuto }),
    ).toBeInTheDocument();
  });

  it("speed panel closes on an outside pointerdown", () => {
    renderBar();
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    expect(
      screen.getAllByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel }).length,
    ).toBeGreaterThanOrEqual(1);
    fireEvent.pointerDown(document.body);
    expect(screen.queryAllByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel })).toHaveLength(0);
  });

  it("speed panel closes on Escape", () => {
    renderBar();
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    expect(
      screen.getAllByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel }).length,
    ).toBeGreaterThanOrEqual(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryAllByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel })).toHaveLength(0);
  });
});

// ===========================================================================
// CB11 — Phone-player touch gate (decisions D4–D8)
//
// jsdom cannot evaluate the `@max-[480px]/player:` container query (no layout),
// so the PIXEL threshold itself is verified only in a real browser / e2e. What
// IS deterministic here is the *touch gate*: whether the hide/enlarge utility
// classes are applied at all. They must be present only when isTouch is true.
// Controls stay MOUNTED in both cases (CSS-hide only, D6) — so they remain
// queryable by all the CB1–CB6 tests regardless of isTouch.
// ===========================================================================

describe("ControlBar — phone-player touch gate (CB11)", () => {
  const HIDE = "@max-[480px]/player:hidden";
  const BIG_H = "@max-[480px]/player:h-11";

  it("on touch: play/back/forward carry the hide class; the whole volume control drops", () => {
    renderBar({ isTouch: true, state: { isPlaying: false } });
    for (const name of [WATCH_COPY.controlBar.play, `${WATCH_COPY.controlBar.backPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}`, `${WATCH_COPY.controlBar.forwardPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}`]) {
      expect(screen.getByRole("button", { name }).className).toContain(HIDE);
    }
    // Mute + slider drop together via their shared wrapper (the mute button's
    // parent), so the speaker icon disappears on the phone player too.
    const volWrap = screen.getByRole("button", { name: WATCH_COPY.controlBar.mute }).parentElement;
    expect(volWrap?.className).toContain(HIDE);
  });

  it("on touch: the dropped controls are still MOUNTED (DOM-stable, CSS-hide only)", () => {
    renderBar({ isTouch: true, state: { isPlaying: false } });
    // Same queries the CB1/CB6 tests rely on — must still resolve.
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.play })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `${WATCH_COPY.controlBar.backPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}` })).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: WATCH_COPY.controlBar.volume })).toBeInTheDocument();
  });

  it("on non-touch: NONE of those controls carry the hide class (full bar retained)", () => {
    renderBar({ isTouch: false, state: { isPlaying: false } });
    for (const name of [WATCH_COPY.controlBar.play, `${WATCH_COPY.controlBar.backPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}`, `${WATCH_COPY.controlBar.forwardPrefix} 10 ${WATCH_COPY.controlBar.secondsUnit}`]) {
      expect(screen.getByRole("button", { name }).className).not.toContain(HIDE);
    }
    const volWrap = screen.getByRole("button", { name: WATCH_COPY.controlBar.mute }).parentElement;
    expect(volWrap?.className).not.toContain(HIDE);
  });

  it("on touch: surviving icon buttons (settings/fullscreen) carry the 44px enlarge class", () => {
    renderBar({ isTouch: true, state: { muted: false, volume: 0.8 } });
    for (const name of [WATCH_COPY.controlBar.settings.ariaLabel, WATCH_COPY.controlBar.enterFullscreen]) {
      expect(screen.getByRole("button", { name }).className).toContain(BIG_H);
    }
  });

  it("on non-touch: survivors do NOT carry the enlarge class", () => {
    renderBar({ isTouch: false, state: { muted: false, volume: 0.8 } });
    for (const name of [WATCH_COPY.controlBar.settings.ariaLabel, WATCH_COPY.controlBar.enterFullscreen]) {
      expect(screen.getByRole("button", { name }).className).not.toContain(BIG_H);
    }
  });
});

// ===========================================================================
// CB12 — bottom sheet on touch (windowed)
//
// Asserts the BottomSheet path: isTouch=true + non-fullscreen → useSheet=true.
// All tests use the existing renderBar helper with isTouch:true.
// ===========================================================================

describe("ControlBar — bottom sheet on touch (windowed) (CB12)", () => {
  const LEVELS: QualityLevel[] = [
    { index: 0, height: 480 },
    { index: 1, height: 1080 },
  ];

  // ---------------------------------------------------------------------------
  // Speed sheet
  // ---------------------------------------------------------------------------

  it("clicking Speed opens a BottomSheet dialog (not a popover)", () => {
    renderBar({ isTouch: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    // BottomSheet portals to document.body
    expect(document.body.contains(dialog)).toBe(true);
  });

  it("the speed slider is inside the sheet dialog", () => {
    renderBar({ isTouch: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    const dialog = screen.getByRole("dialog");
    const slider = screen.getByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel });
    expect(dialog.contains(slider)).toBe(true);
  });

  it("tapping the scrim dismisses the speed sheet", () => {
    renderBar({ isTouch: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("sheet-scrim"));
    // The sheet plays its slide-out, then unmounts on transitionend.
    fireEvent.transitionEnd(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("selecting a preset auto-closes the sheet and calls onPlaybackRateChange", () => {
    const onPlaybackRateChange = vi.fn();
    renderBar({ isTouch: true, onPlaybackRateChange });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    fireEvent.click(screen.getByRole("button", { name: `${WATCH_COPY.controlBar.speed.setToPrefix} 1.5` }));
    expect(onPlaybackRateChange).toHaveBeenCalledWith(1.5);
    fireEvent.transitionEnd(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("dragging the speed slider does NOT close the sheet", () => {
    renderBar({ isTouch: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    const slider = screen.getByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel });
    fireEvent.change(slider, { target: { value: "1.35" } });
    // Sheet must remain open after a slider drag
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  // ---------------------------------------------------------------------------
  // Settings sheet
  // ---------------------------------------------------------------------------

  it("clicking Settings opens a BottomSheet dialog", () => {
    renderBar({ isTouch: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  // REVERSED (player-watch-redesign fix 2): this test used to assert the
  // shortcuts row was ABSENT on the sheet path — that was the accidental
  // viewport-driven feature loss the fix restores, not intended behaviour.
  // The row (and its "shortcuts" sub-panel) must now reach touch users too.
  it("settings sheet root DOES show the Keyboard-shortcuts row on touch (restored)", () => {
    renderBar({ isTouch: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    expect(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts)).toBeInTheDocument();
  });

  it("drilling into Keyboard shortcuts from the sheet shows the reference card", () => {
    renderBar({ isTouch: true, skipSeconds: 10 });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts));
    // The dialog stays open (still drilled-in, not closed) and shows a
    // shortcut reference row (Space/K -> play/pause).
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(WATCH_COPY.controlBar.shortcuts.playPause)).toBeInTheDocument();
  });

  it("settings sheet root shows the Skip row", () => {
    renderBar({ isTouch: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    expect(screen.getByText(WATCH_COPY.controlBar.settings.skip)).toBeInTheDocument();
  });

  it("settings Quality drill-down works in the sheet and closes on selection", () => {
    const onQualityChange = vi.fn();
    renderBar({ isTouch: true, qualityLevels: LEVELS, currentQuality: -1, onQualityChange });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    // Drill into Quality
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.quality));
    // The quality options appear inside the (still-open) sheet
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setToPrefix} 1080p` }));
    expect(onQualityChange).toHaveBeenCalledWith(1);
    // Sheet slides out, then unmounts on transitionend.
    fireEvent.transitionEnd(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a pointerdown inside the sheet does NOT close it (portal regression)", () => {
    // The reported bug: the sheet content is portalled to document.body, outside
    // the gear's wrapper ref. The control-bar's document-level `pointerdown`
    // outside-click listener therefore treated every tap inside the sheet as an
    // outside click and slammed it shut before a row could drill in. The fix
    // disables that listener on the sheet path. fireEvent.click never dispatches
    // pointerdown, so this must fire pointerDown explicitly to guard the fix.
    renderBar({ isTouch: true, qualityLevels: LEVELS, currentQuality: -1 });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    const quality = screen.getByText(WATCH_COPY.controlBar.settings.quality);
    fireEvent.pointerDown(quality);
    // Sheet must still be open after a pointerdown on a row.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // And drilling in still works.
    fireEvent.click(quality);
    expect(
      screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setToPrefix} 1080p` }),
    ).toBeInTheDocument();
  });

  it("settings Skip drill-down works in the sheet and closes on selection", () => {
    const onSkipSecondsChange = vi.fn();
    renderBar({ isTouch: true, skipSeconds: 5, onSkipSecondsChange });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.skip));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setSkipToPrefix} 30 ${WATCH_COPY.controlBar.secondsUnit}` }));
    expect(onSkipSecondsChange).toHaveBeenCalledWith(30);
    fireEvent.transitionEnd(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("tapping the scrim dismisses the settings sheet", () => {
    renderBar({ isTouch: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("sheet-scrim"));
    fireEvent.transitionEnd(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  // ---------------------------------------------------------------------------
  // onMenuOpenChange callback (sheet path)
  // ---------------------------------------------------------------------------

  it("onMenuOpenChange fires true when speed sheet opens, false when it closes", () => {
    const onMenuOpenChange = vi.fn();
    renderBar({ isTouch: true, onMenuOpenChange });
    // Open
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    expect(onMenuOpenChange).toHaveBeenCalledWith(true);
    // Close via scrim
    fireEvent.click(screen.getByTestId("sheet-scrim"));
    expect(onMenuOpenChange).toHaveBeenCalledWith(false);
  });

  it("onMenuOpenChange fires true when settings sheet opens, false when it closes", () => {
    const onMenuOpenChange = vi.fn();
    renderBar({ isTouch: true, onMenuOpenChange });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    expect(onMenuOpenChange).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByTestId("sheet-scrim"));
    expect(onMenuOpenChange).toHaveBeenCalledWith(false);
  });

  // ---------------------------------------------------------------------------
  // Fullscreen edge case: useSheet becomes false → popover path
  // ---------------------------------------------------------------------------

  it("with isTouch=true and isFullscreen=true, speed click opens IN-FRAME popover (no dialog)", () => {
    // When fullscreen, useSheet=false, so the anchored popover is used.
    renderBar({ isTouch: true, fullscreen: { isFullscreen: true } });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    // No dialog — the popover is an absolute <div>, not a role="dialog"
    expect(screen.queryByRole("dialog")).toBeNull();
    // But the slider IS present (popover opened)
    expect(screen.getByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel })).toBeInTheDocument();
  });

  // ---------------------------------------------------------------------------
  // Sanity: non-touch uses popover (no dialog)
  // ---------------------------------------------------------------------------

  it("on non-touch (isTouch=false), speed click does NOT produce a dialog", () => {
    renderBar({ isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Slider is present via the absolute popover div
    expect(screen.getByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel })).toBeInTheDocument();
  });

  it("on non-touch (isTouch=false), settings click does NOT produce a dialog", () => {
    renderBar({ isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Keyboard shortcuts row IS present (popover path keeps it)
    expect(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts)).toBeInTheDocument();
  });
});

// ===========================================================================
// CB13 — thumbnailFor prop is wired from ControlBar through to Scrubber
//
// Verifies end-to-end wiring: a thumbnailFor resolver supplied to ControlBar
// reaches the Scrubber and surfaces a scrub-thumb image during a drag. Mirrors
// the SC10-E drag technique from scrubber.test.tsx so no pointer-hover setup
// is needed — fireEvent.change drives dragValue directly.
// ===========================================================================

// FakeImage for CB13 — same controllable pattern as use-held-thumbnail.test.ts.
let cb13CreatedImages: CB13FakeImage[] = [];

class CB13FakeImage {
  src: string = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  readonly resolveDecodeInternal: () => void;
  private readonly _decodePromise: Promise<void>;

  constructor() {
    let res!: () => void;
    this._decodePromise = new Promise<void>((resolve) => { res = resolve; });
    this.resolveDecodeInternal = res;
    cb13CreatedImages.push(this);
  }

  decode(): Promise<void> {
    return this._decodePromise;
  }
}

describe("ControlBar — thumbnailFor wired to Scrubber (CB13)", () => {
  beforeEach(() => {
    cb13CreatedImages = [];
    // Install FakeImage so useHeldThumbnail's decode() is controllable.
    vi.stubGlobal("Image", CB13FakeImage);

    // Stub layout so the Scrubber's track-dimension reads are non-zero. Only
    // needed for pointer-hover paths (SC10-A/F), but included here to match
    // the SC10 setup pattern and prevent unexpected zeros on any internal call.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 200,
      top: 0,
      right: 200,
      bottom: 4,
      height: 4,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    // Make rAF synchronous so any rAF-throttled hoverState updates flush
    // inside act() without requiring fake timers.
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    vi.stubGlobal("cancelAnimationFrame", (_id: number) => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("a thumbnailFor resolver supplied to ControlBar reaches the Scrubber (drag shows scrub-thumb)", async () => {
    const thumbnailFor = (t: number): ThumbnailFrame => ({
      url: `https://cdn.example.com/seek/frame-${Math.round(t)}.jpg`,
      x: 0,
      y: 0,
      w: 300,
      h: 168.75,
    });

    // canPlay=true so the Scrubber is enabled and responds to drags.
    const { videoRef } = renderBar({ canPlay: true, thumbnailFor });

    // Fire loadedmetadata so the Scrubber learns the video duration (120s),
    // which it needs to compute thumbnail time from the dragged slider value.
    await act(async () => {
      videoRef.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // Drag the Seek slider to 90s. The Scrubber goes into drag mode, calls
    // thumbnailFor(90), and useHeldThumbnail begins decoding the sheet.
    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    await act(async () => {
      // width=200, duration=120 → clientX for 90s = 90/120*200 = 150
      fireEvent.pointerDown(slider, { clientX: 150, pointerId: 1 });
      fireEvent.pointerMove(slider, { clientX: 150, pointerId: 1 });
    });

    // Resolve the FakeImage decode so displayed updates and scrub-thumb appears.
    await act(async () => {
      const img = cb13CreatedImages.find((i) =>
        i.src.includes("frame-90.jpg"),
      );
      expect(img).toBeDefined();
      img!.resolveDecodeInternal();
    });

    const thumb = document.querySelector(
      "[data-testid='scrub-thumb']",
    ) as HTMLElement | null;
    expect(thumb).not.toBeNull();
    expect(thumb!.style.backgroundImage).toContain("frame-90.jpg");
  });
});

// ===========================================================================
// CB14 — onScrubbingChange prop is wired from ControlBar through to Scrubber.
//
// Verifies the pass-through: a pointer drag on the Seek slider surfaces the
// Scrubber's scrubbing signal back out through ControlBar to CoursePlayer (which
// uses it to suppress the center ▶). The Scrubber's own emission contract is
// covered by scrubber.test.tsx SC15 — here we only prove the wiring reaches it.
// ===========================================================================

describe("ControlBar — onScrubbingChange wired to Scrubber (CB14)", () => {
  it("a pointer drag emits the scrubbing signal supplied to ControlBar", async () => {
    const onScrubbingChange = vi.fn();
    const { videoRef } = renderBar({ canPlay: true, onScrubbingChange });

    await act(async () => {
      videoRef.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    fireEvent.pointerDown(slider, { clientX: 0, pointerId: 1 });

    expect(onScrubbingChange).toHaveBeenCalledWith(true);
  });
});

// ===========================================================================
// CB15 — wide-viewport touch (iPad) uses the popover, NOT the sheet (bug 4)
//
// The sheet must now be gated on a NARROW viewport (matchMedia max-width:768px)
// in addition to touch + windowed. A full-screen-sized iPad is touch + windowed
// but NOT narrow, so it must get the anchored popover — the bottom-sheet there
// felt out of place. Phones (narrow) keep the sheet (guarded below + by CB12).
// ===========================================================================

describe("ControlBar — wide-viewport touch uses popover (CB15)", () => {
  it("touch + wide viewport: Speed opens a popover, not a dialog", () => {
    renderBar({ isTouch: true, viewportNarrow: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // The popover still renders the slider (proves the panel opened).
    expect(screen.getByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel })).toBeInTheDocument();
  });

  it("touch + wide viewport: Settings opens a popover with the Keyboard-shortcuts row", () => {
    renderBar({ isTouch: true, viewportNarrow: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // The shortcuts row only exists on the popover path — its presence proves
    // the popover (not the sheet) was chosen.
    expect(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts)).toBeInTheDocument();
  });

  it("touch + NARROW viewport still uses the sheet (regression guard)", () => {
    renderBar({ isTouch: true, viewportNarrow: true });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

// ===========================================================================
// CB16 — onMenuOpenChange fires on the POPOVER path too (bug 4 follow-on)
//
// Switching iPad to the popover means an open Settings/Speed popover is no
// longer a sheet, so the old sheet-only `onSheetOpenChange` would never fire
// and the 2.5s auto-hide could yank an open popover. The renamed
// onMenuOpenChange must fire for EITHER surface so CoursePlayer can pin the bar.
// ===========================================================================

describe("ControlBar — onMenuOpenChange fires on the popover path (CB16)", () => {
  it("fires true/false for the speed POPOVER (non-touch)", () => {
    const onMenuOpenChange = vi.fn();
    renderBar({ isTouch: false, onMenuOpenChange });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    expect(onMenuOpenChange).toHaveBeenCalledWith(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onMenuOpenChange).toHaveBeenCalledWith(false);
  });

  it("fires true for the settings POPOVER on wide-viewport touch (iPad)", () => {
    const onMenuOpenChange = vi.fn();
    renderBar({ isTouch: true, viewportNarrow: false, onMenuOpenChange });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    expect(onMenuOpenChange).toHaveBeenCalledWith(true);
  });
});

// ===========================================================================
// CB17 — popover / menu surfaces disable text selection (bug 2)
//
// iOS long-press was selecting control labels / popping the callout menu. The
// portalled BottomSheet card is covered in bottom-sheet.test.tsx; here we cover
// the in-frame popover surfaces, which all share the `menuPanel` class string.
// ===========================================================================

describe("ControlBar — popover surfaces disable text selection (CB17)", () => {
  it("the settings popover menu carries select-none", () => {
    renderBar({ isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
    expect(screen.getByRole("menu").className).toContain("select-none");
  });

  it("the speed popover surface carries select-none", () => {
    renderBar({ isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    const slider = screen.getByRole("slider", { name: WATCH_COPY.controlBar.speed.playbackAriaLabel });
    // The popover panel is the slider's nearest select-none ancestor.
    expect(slider.closest(".select-none")).not.toBeNull();
  });
});

// ===========================================================================
// CB18 — Chapter widget + list
//
// Tests the adaptive chapter widget added in Subtask D. Key scenarios:
//   • Widget is hidden when chapters.length < 2.
//   • Title button shows active chapter; clicking opens the list.
//   • Row click calls onSeekToChapter and closes the list.
//   • ‹ prev / next › chevrons render on both desktop and touch; next disabled
//     on last chapter.
//   • Touch + narrow: chevrons still present and functional; BottomSheet path.
//   • onMenuOpenChange fires true when the list opens.
// ===========================================================================

const CHAPTERS: NormalizedChapter[] = [
  { start: 0, end: 30, title: "Intro" },
  { start: 30, end: 60, title: "Chapter 2" },
  { start: 60, end: 120, title: "Chapter 3" },
];

describe("ControlBar — chapter widget + list (CB18)", () => {
  // ---- Hidden when chapters.length < 2 ----

  it("no Chapters button when chapters prop is omitted", () => {
    renderBar();
    expect(screen.queryByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel })).toBeNull();
  });

  it("no Chapters button when chapters is an empty array", () => {
    renderBar({ chapters: [] });
    expect(screen.queryByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel })).toBeNull();
  });

  it("no Chapters button when chapters has exactly one entry", () => {
    renderBar({ chapters: [{ start: 0, end: 120, title: "Only" }] });
    expect(screen.queryByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel })).toBeNull();
  });

  // ---- Trigger button visible with >= 2 chapters ----

  it("shows the Chapters trigger button when chapters.length >= 2", () => {
    renderBar({ chapters: CHAPTERS, currentChapterIndex: 0 });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel })).toBeInTheDocument();
  });

  it("title button shows the active chapter title (index 1 = Chapter 2)", () => {
    renderBar({ chapters: CHAPTERS, currentChapterIndex: 1 });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }).textContent).toContain("Chapter 2");
  });

  it("defaults to first chapter title when currentChapterIndex is -1", () => {
    renderBar({ chapters: CHAPTERS, currentChapterIndex: -1 });
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }).textContent).toContain("Intro");
  });

  // ---- List opens / closes / calls callback ----

  it("clicking the trigger opens a list with one row per chapter (popover path)", () => {
    renderBar({ chapters: CHAPTERS, currentChapterIndex: 0, isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(3);
  });

  it("each row has aria-label 'Go to chapter: <title>'", () => {
    renderBar({ chapters: CHAPTERS, currentChapterIndex: 0, isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    for (const ch of CHAPTERS) {
      expect(
        screen.getByRole("menuitemradio", {
          name: `${WATCH_COPY.controlBar.chapters.goToPrefix}: ${ch.title}`,
        }),
      ).toBeInTheDocument();
    }
  });

  it("clicking a row calls onSeekToChapter with that chapter's start time", () => {
    const onSeekToChapter = vi.fn();
    renderBar({ chapters: CHAPTERS, currentChapterIndex: 0, onSeekToChapter, isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.chapters.goToPrefix}: Chapter 2` }));
    expect(onSeekToChapter).toHaveBeenCalledWith(30);
  });

  it("clicking a row closes the chapter list", () => {
    const onSeekToChapter = vi.fn();
    renderBar({ chapters: CHAPTERS, currentChapterIndex: 0, onSeekToChapter, isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.chapters.goToPrefix}: Chapter 2` }));
    expect(screen.queryByRole("menuitemradio")).toBeNull();
  });

  it("active row is aria-checked='true', others are 'false'", () => {
    renderBar({ chapters: CHAPTERS, currentChapterIndex: 1, isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    expect(
      screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.chapters.goToPrefix}: Chapter 2` }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.chapters.goToPrefix}: Intro` }),
    ).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.chapters.goToPrefix}: Chapter 3` }),
    ).toHaveAttribute("aria-checked", "false");
  });

  // ---- Prev/next chevrons: render identically on desktop and touch ----

  describe.each([
    { label: "desktop", isTouch: false },
    { label: "touch", isTouch: true },
  ])("$label: prev/next chevrons", ({ isTouch }) => {
    it("renders Previous chapter and Next chapter buttons", () => {
      renderBar({ chapters: CHAPTERS, currentChapterIndex: 1, isTouch });
      expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.previous })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.next })).toBeInTheDocument();
    });

    it("Next chapter button is NOT disabled when not on the last chapter", () => {
      renderBar({ chapters: CHAPTERS, currentChapterIndex: 1, isTouch });
      expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.next })).not.toBeDisabled();
    });

    it("Next chapter button IS disabled when on the last chapter", () => {
      renderBar({ chapters: CHAPTERS, currentChapterIndex: 2, isTouch });
      expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.next })).toBeDisabled();
    });

    it("Previous chapter is never disabled (even on the first chapter)", () => {
      renderBar({ chapters: CHAPTERS, currentChapterIndex: 0, isTouch });
      expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.previous })).not.toBeDisabled();
    });

    it("clicking Previous chapter calls onPrevChapter", () => {
      const onPrevChapter = vi.fn();
      renderBar({ chapters: CHAPTERS, currentChapterIndex: 1, isTouch, onPrevChapter });
      fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.previous }));
      expect(onPrevChapter).toHaveBeenCalledTimes(1);
    });

    it("clicking Next chapter calls onNextChapter", () => {
      const onNextChapter = vi.fn();
      renderBar({ chapters: CHAPTERS, currentChapterIndex: 1, isTouch, onNextChapter });
      fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.next }));
      expect(onNextChapter).toHaveBeenCalledTimes(1);
    });
  });

  // ---- Touch + narrow: chevrons still present and functional, BottomSheet path for the list ----

  it("touch+narrow: Previous chapter and Next chapter buttons are present and functional", () => {
    const onPrevChapter = vi.fn();
    const onNextChapter = vi.fn();
    renderBar({
      chapters: CHAPTERS,
      currentChapterIndex: 1,
      isTouch: true,
      viewportNarrow: true,
      onPrevChapter,
      onNextChapter,
    });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.previous }));
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.next }));
    expect(onPrevChapter).toHaveBeenCalledTimes(1);
    expect(onNextChapter).toHaveBeenCalledTimes(1);
  });

  it("touch+narrow: opening the chapter list uses the BottomSheet path (dialog)", () => {
    renderBar({
      chapters: CHAPTERS,
      currentChapterIndex: 0,
      isTouch: true,
      viewportNarrow: true,
    });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("touch+narrow: chapter rows appear inside the sheet dialog", () => {
    renderBar({
      chapters: CHAPTERS,
      currentChapterIndex: 0,
      isTouch: true,
      viewportNarrow: true,
    });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    const dialog = screen.getByRole("dialog");
    const rows = screen.getAllByRole("menuitemradio");
    expect(rows).toHaveLength(3);
    expect(dialog.contains(rows[0])).toBe(true);
  });

  // ---- onMenuOpenChange ----

  it("onMenuOpenChange fires true when the chapter list opens", () => {
    const onMenuOpenChange = vi.fn();
    renderBar({
      chapters: CHAPTERS,
      currentChapterIndex: 0,
      onMenuOpenChange,
      isTouch: false,
    });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    expect(onMenuOpenChange).toHaveBeenCalledWith(true);
  });

  it("onMenuOpenChange fires false when the chapter list closes via outside pointerdown", () => {
    const onMenuOpenChange = vi.fn();
    renderBar({
      chapters: CHAPTERS,
      currentChapterIndex: 0,
      onMenuOpenChange,
      isTouch: false,
    });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    expect(onMenuOpenChange).toHaveBeenCalledWith(true);
    fireEvent.pointerDown(document.body);
    expect(onMenuOpenChange).toHaveBeenCalledWith(false);
  });

  it("chapter list closes on Escape", () => {
    renderBar({ chapters: CHAPTERS, currentChapterIndex: 0, isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(3);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menuitemradio")).toBeNull();
  });
});

// ===========================================================================
// CB19 — 44px minimum touch targets on settings-menu interactive rows (F20)
//
// The gear menu's root rows, sub-panel back-headers, and option rows were
// ~31–34px tall (px-[11px] py-[9px] text-[13px]), below the 44px minimum
// touch target. min-h-[44px] is added to every INTERACTIVE row (authored once,
// reused by both the BottomSheet and popover render paths — asserting via the
// popover path here is sufficient since the JSX is shared). The static <dl>
// keyboard-shortcuts readout and the speed-preset chips are NOT touch targets
// and must stay untouched (guarded below).
// ===========================================================================

describe("ControlBar — 44px minimum touch targets on menu rows (CB19 / F20)", () => {
  const LEVELS: QualityLevel[] = [
    { index: 0, height: 480 },
    { index: 1, height: 1080 },
  ];
  const MIN_H = "min-h-[44px]";

  function openSettings() {
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.settings.ariaLabel }));
  }

  it("root menu rows (Quality, Skip, Keyboard shortcuts) carry min-h-[44px]", () => {
    renderBar({ qualityLevels: LEVELS, currentQuality: -1 });
    openSettings();
    const qualityBtn = screen.getByText(WATCH_COPY.controlBar.settings.quality).closest("button");
    const skipBtn = screen.getByText(WATCH_COPY.controlBar.settings.skip).closest("button");
    const shortcutsBtn = screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts).closest("button");
    expect(qualityBtn?.className).toContain(MIN_H);
    expect(skipBtn?.className).toContain(MIN_H);
    expect(shortcutsBtn?.className).toContain(MIN_H);
  });

  it("sub-panel back-header rows (Quality/Skip/Shortcuts) carry min-h-[44px]", () => {
    renderBar({ qualityLevels: LEVELS, currentQuality: -1 });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.quality));
    expect(screen.getByText(WATCH_COPY.controlBar.settings.quality).closest("button")?.className).toContain(MIN_H);

    cleanup();
    renderBar({ skipSeconds: 10 });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.skip));
    expect(screen.getByText(WATCH_COPY.controlBar.settings.skip).closest("button")?.className).toContain(MIN_H);

    cleanup();
    renderBar();
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts));
    expect(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts).closest("button")?.className).toContain(MIN_H);
  });

  it("quality option rows (rendition + Auto) carry min-h-[44px]", () => {
    renderBar({ qualityLevels: LEVELS, currentQuality: -1 });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.quality));
    expect(
      screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setToPrefix} 1080p` }).className,
    ).toContain(MIN_H);
    expect(
      screen.getByRole("menuitemradio", { name: WATCH_COPY.controlBar.settings.setToAuto }).className,
    ).toContain(MIN_H);
  });

  it("skip-interval option rows carry min-h-[44px]", () => {
    renderBar({ skipSeconds: 10 });
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.skip));
    expect(
      screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.settings.setSkipToPrefix} 30 ${WATCH_COPY.controlBar.secondsUnit}` }).className,
    ).toContain(MIN_H);
  });

  it("chapter list rows carry min-h-[44px]", () => {
    renderBar({ chapters: CHAPTERS, currentChapterIndex: 0, isTouch: false });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.chapters.triggerAriaLabel }));
    expect(
      screen.getByRole("menuitemradio", { name: `${WATCH_COPY.controlBar.chapters.goToPrefix}: Chapter 2` }).className,
    ).toContain(MIN_H);
  });

  it("does NOT apply min-h-[44px] to the static keyboard-shortcuts <dl> readout rows", () => {
    renderBar();
    openSettings();
    fireEvent.click(screen.getByText(WATCH_COPY.controlBar.settings.keyboardShortcuts));
    const dl = document.querySelector("dl");
    expect(dl).not.toBeNull();
    const rows = dl!.querySelectorAll("div");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of Array.from(rows)) {
      expect((row as HTMLElement).className).not.toContain(MIN_H);
    }
  });

  it("does NOT apply min-h-[44px] to the speed preset chips (out of scope)", () => {
    renderBar({ playbackRate: 1 });
    fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label }));
    const chip = screen.getAllByRole("button", { name: `${WATCH_COPY.controlBar.speed.setToPrefix} 1.5` })[0];
    expect(chip.className).not.toContain(MIN_H);
  });
});

// ===========================================================================
// CB-H3 — iOS hides the no-op graduated volume slider; Mute stays (H3)
//
// iOS Safari silently ignores HTMLMediaElement.volume sets, so the slider
// misleads users into thinking it does something. Mute (a real, working
// operation on iOS) must stay untouched.
// ===========================================================================

describe("ControlBar — iOS hides the graduated volume slider (H3)", () => {
  beforeEach(() => {
    vi.mocked(isIOS).mockReturnValue(false);
  });

  it("hides the Volume slider on iOS but keeps the Mute button", () => {
    vi.mocked(isIOS).mockReturnValue(true);
    renderBar();
    expect(
      screen.queryByRole("slider", { name: WATCH_COPY.controlBar.volume }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: WATCH_COPY.controlBar.mute })).toBeInTheDocument();
  });

  it("shows the Volume slider on non-iOS", () => {
    vi.mocked(isIOS).mockReturnValue(false);
    renderBar();
    expect(screen.getByRole("slider", { name: WATCH_COPY.controlBar.volume })).toBeInTheDocument();
  });
});

// ===========================================================================
// CB-H2 — volume slider always revealed on non-iOS touch devices (H2)
//
// The slider was only ever revealed via group-hover/focus-visible, which a
// coarse-pointer (touch) device without hover can never trigger. isTouch
// (already computed by CoursePlayer for the phone-player treatment) now also
// drives an always-revealed state, independent of hover/focus.
// ===========================================================================

describe("ControlBar — touch reveal for the volume slider (H2)", () => {
  beforeEach(() => {
    vi.mocked(isIOS).mockReturnValue(false);
  });

  it("is fully revealed (opacity-100, w-[60px]) on a non-iOS touch device without hover", () => {
    renderBar({ isTouch: true });
    const slider = screen.getByRole("slider", { name: WATCH_COPY.controlBar.volume });
    // Split into exact class tokens — a substring check would false-pass
    // against the modifier-prefixed "group-hover/vol:opacity-100".
    const classes = slider.className.split(/\s+/);
    expect(classes).toContain("opacity-100");
    expect(classes).toContain("w-[60px]");
  });

  it("stays hover/focus-revealed only (opacity-0 by default) on a non-touch device", () => {
    renderBar({ isTouch: false });
    const slider = screen.getByRole("slider", { name: WATCH_COPY.controlBar.volume });
    const classes = slider.className.split(/\s+/);
    expect(classes).toContain("opacity-0");
    expect(classes).not.toContain("opacity-100");
  });
});
