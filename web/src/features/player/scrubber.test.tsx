// @vitest-environment jsdom
//
// Lane D — Scrubber component tests.
//
// The Scrubber is the high-frequency seek bar (D6). It subscribes directly to
// the video element and keeps its own local state for currentTime, duration, and
// bufferedEnd — isolating the 4×/sec timeupdate re-renders from the rest of the
// player tree.
//
// Test plan:
//   SC1 — Mounts and renders a range input with aria-label="Seek".
//   SC2 — timeupdate + loadedmetadata events update the range value.
//   SC3 — Buffered shading width reflects mocked buffered ranges.
//   SC4 — Changing the range input fires onSeek with the numeric value.
//   SC5 — disabled prop disables the range input.
//   SC6 — Cleans up event listeners on unmount.
//   SC7 — Phone hit-area gate (D8).
//   SC8 — Drag preview: no thrash + floating timestamp bubble (D2).
//   SC9 — No jump-back on release + authoritative `seeked` correction.
//   SC10 — Seek preview thumbnails (hover + drag).
//   SC12 — Immediate fill update on `seeking` (before timeupdate).
//   SC13 — Pause-while-dragging (pointer drag only; resume on release/cancel).
//   SC14 — Bar readout preview: onScrubPreview emits during scrub, sticky on
//          commit (cleared on first timeupdate/seeked), null on cancel.
//   SC20 — Chapter segmentation: gap dividers + chapter title in preview card.
//
// The "currentTime / duration" readout moved out of the Scrubber into the
// isolated <TimeReadout> leaf (see time-readout.test.tsx).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import React from "react";
import { Scrubber, previewCardLeft } from "./scrubber";
import type { ThumbnailFrame } from "./thumbnail-frame";
import type { NormalizedChapter } from "./chapters";
import { WATCH_COPY } from "./watch-copy";

// ---------------------------------------------------------------------------
// FakeImage — controllable stand-in for window.Image used in SC10 tests.
//
// Matches the pattern from use-held-thumbnail.test.ts so both test suites
// drive decode resolution the same way.
// ---------------------------------------------------------------------------

let scrubbingCreatedImages: FakeImageForScrubber[] = [];

class FakeImageForScrubber {
  src: string = "";
  // Mirrors HTMLImageElement.fetchPriority. Default "" (browser default).
  // Speculative fetches (prefetch + warm-on-ready) set this to "low" so they
  // don't contend with HLS media segments; the on-demand decode image stays "".
  fetchPriority: string = "";
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  readonly resolveDecodeInternal: () => void;
  readonly rejectDecodeInternal: (err?: Error) => void;

  private readonly _decodePromise: Promise<void>;

  constructor() {
    let res!: () => void;
    let rej!: (err?: Error) => void;
    this._decodePromise = new Promise<void>((resolve, reject) => {
      res = resolve;
      rej = reject;
    });
    this.resolveDecodeInternal = res;
    this.rejectDecodeInternal = (err?: Error) =>
      rej(err ?? new Error("decode failed"));
    scrubbingCreatedImages.push(this);
  }

  decode(): Promise<void> {
    return this._decodePromise;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a fake videoRef with a real HTMLVideoElement and stub out the
 * read-only properties (duration, currentTime, buffered) we need.
 */
function buildVideoRef(opts: {
  duration?: number;
  currentTime?: number;
  bufferedEnd?: number | null;
  /** Drives the `wasPlaying` capture for pause-on-scrub (SC13). Default true. */
  paused?: boolean;
}): React.RefObject<HTMLVideoElement | null> {
  const video = document.createElement("video");

  Object.defineProperty(video, "duration", {
    configurable: true,
    get: () => opts.duration ?? NaN,
  });

  Object.defineProperty(video, "paused", {
    configurable: true,
    get: () => opts.paused ?? true,
  });

  // currentTime is writable in HTMLVideoElement but we override it here so
  // tests can set arbitrary values without triggering media errors in jsdom.
  Object.defineProperty(video, "currentTime", {
    configurable: true,
    writable: true,
    value: opts.currentTime ?? 0,
  });

  if (opts.bufferedEnd != null) {
    Object.defineProperty(video, "buffered", {
      configurable: true,
      get: () => ({
        length: 1,
        start: () => 0,
        end: () => opts.bufferedEnd as number,
      }),
    });
  } else {
    Object.defineProperty(video, "buffered", {
      configurable: true,
      get: () => ({ length: 0, start: () => 0, end: () => 0 }),
    });
  }

  return { current: video };
}

/**
 * Drive a pointer drag/tap on the role="slider" div to a target time `value`
 * (seconds). Mocks the slider's rect as {left:0, width:duration} so clientX maps
 * 1:1 to seconds. `steps` lets a test fire intermediate drag positions before the
 * final value; pass [] for a pure tap to `value`.
 */
function dragTo(
  slider: HTMLElement,
  value: number,
  duration: number,
  steps: number[] = [],
) {
  vi.spyOn(slider, "getBoundingClientRect").mockReturnValue({
    left: 0, width: duration, top: 0, right: duration, bottom: 4, height: 4,
    x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
  fireEvent.pointerDown(slider, { clientX: steps[0] ?? value, pointerId: 1 });
  for (const s of steps) fireEvent.pointerMove(slider, { clientX: s, pointerId: 1 });
  fireEvent.pointerMove(slider, { clientX: value, pointerId: 1 });
  fireEvent.pointerUp(slider, { clientX: value, pointerId: 1 });
}

/**
 * Begin a pointer drag and move to `value` WITHOUT releasing — for tests that
 * assert mid-drag state (no commit). Same 1:1 rect mock as dragTo.
 */
function dragStart(slider: HTMLElement, value: number, duration: number) {
  vi.spyOn(slider, "getBoundingClientRect").mockReturnValue({
    left: 0, width: duration, top: 0, right: duration, bottom: 4, height: 4,
    x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
  fireEvent.pointerDown(slider, { clientX: value, pointerId: 1 });
  fireEvent.pointerMove(slider, { clientX: value, pointerId: 1 });
}

/** Cancel an in-flight pointer drag. */
function dragCancel(slider: HTMLElement) {
  fireEvent.pointerCancel(slider, { pointerId: 1 });
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  // No fake timers needed — we use real events.
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// SC1 — Mounts and renders a seek range input.
// ---------------------------------------------------------------------------

describe("Scrubber — mounting (SC1)", () => {
  it("renders a range input with aria-label='Seek'", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    expect(screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// SC2 — timeupdate / loadedmetadata events update the range.
// ---------------------------------------------------------------------------

describe("Scrubber — event-driven updates (SC2)", () => {
  it("updates range value after timeupdate", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);

    // Advance currentTime and fire timeupdate.
    (ref.current as HTMLVideoElement & { currentTime: number }).currentTime = 30;
    await act(async () => {
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    // The hand-rolled div exposes its value via aria-valuenow (no input .value).
    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(slider).toHaveAttribute("aria-valuenow", "30");
  });

  it("updates duration after loadedmetadata", async () => {
    const ref = buildVideoRef({ duration: 0, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);

    // Mutate duration and fire loadedmetadata.
    Object.defineProperty(ref.current, "duration", {
      configurable: true,
      get: () => 120,
    });
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // Range max maps to aria-valuemax on the div.
    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(slider).toHaveAttribute("aria-valuemax", "120");
  });

  it("updates range max after durationchange", async () => {
    const ref = buildVideoRef({ duration: 0, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);

    Object.defineProperty(ref.current, "duration", {
      configurable: true,
      get: () => 65,
    });
    await act(async () => {
      ref.current!.dispatchEvent(new Event("durationchange"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(slider).toHaveAttribute("aria-valuemax", "65");
  });
});

// ---------------------------------------------------------------------------
// SC3 — Buffered shading reflects mocked buffered ranges.
// ---------------------------------------------------------------------------

describe("Scrubber — buffered shading (SC3)", () => {
  it("renders buffered layer with correct width when buffered data is present", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0, bufferedEnd: 60 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);

    // Fire loadedmetadata to pick up duration, then progress to pick up buffered.
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
      ref.current!.dispatchEvent(new Event("progress"));
    });

    const bufferedLayer = document.querySelector("[data-testid='buffered-bar']");
    expect(bufferedLayer).not.toBeNull();
    // 60/120 = 50%
    expect((bufferedLayer as HTMLElement).style.width).toBe("50%");
  });

  it("renders buffered layer with 0% width when no buffered data", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0, bufferedEnd: null });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
      ref.current!.dispatchEvent(new Event("progress"));
    });

    const bufferedLayer = document.querySelector("[data-testid='buffered-bar']");
    expect(bufferedLayer).not.toBeNull();
    expect((bufferedLayer as HTMLElement).style.width).toBe("0%");
  });
});

// ---------------------------------------------------------------------------
// SC4 — Seek is committed on release (decision D2: commit-on-release).
//
// Dragging the range fires the React onChange (= DOM "input" event) repeatedly.
// To avoid seek thrash (dozens of real video.currentTime writes per drag), the
// Scrubber no longer seeks on change — it tracks a local dragValue and fires a
// SINGLE onSeek on pointer-up / key-up (the release). These tests assert the
// commit-on-release contract; the no-thrash + bubble details live in SC8.
// ---------------------------------------------------------------------------

describe("Scrubber — commit-on-release onSeek (SC4)", () => {
  it("calls onSeek once with the dragged value on pointer release", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    // Drag to 45 — onSeek must not fire mid-drag, only on release.
    dragStart(slider, 45, 120);
    expect(onSeek).not.toHaveBeenCalled();

    fireEvent.pointerUp(slider, { clientX: 45, pointerId: 1 });
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(45);
  });

  // Keyboard seeking is global-only (course-player) post-rebuild — see
  // ios-drag-seek-custom-scrubber-decisions C4.

  it("passes the exact float value through on release", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 67.5, 120);

    expect(onSeek).toHaveBeenCalledWith(67.5);
  });
});

// ---------------------------------------------------------------------------
// SC8 — Drag preview: no thrash + floating timestamp bubble (decision D2).
//
// While dragging, the Scrubber must NOT touch video.currentTime (no onSeek),
// must drive the knob/fill from the local dragValue (so it doesn't snap back to
// the live currentTime on the next 4 Hz tick), and must show a floating
// timestamp bubble (data-testid="scrub-bubble") reading formatTime(dragValue).
// On release the bubble disappears.
// ---------------------------------------------------------------------------

describe("Scrubber — drag preview + timestamp bubble (SC8)", () => {
  it("does not call onSeek while dragging (only on release)", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 10 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    // Several drag steps — none should seek (no release).
    dragStart(slider, 20, 120);
    fireEvent.pointerMove(slider, { clientX: 40, pointerId: 1 });
    fireEvent.pointerMove(slider, { clientX: 60, pointerId: 1 });
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("fires onPreviewActiveChange(true) when the preview card appears and (false) when it clears", async () => {
    const onPreviewActiveChange = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onPreviewActiveChange={onPreviewActiveChange}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // Mount emits the initial inactive state; ignore anything before the drag.
    onPreviewActiveChange.mockClear();

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    await act(async () => {
      dragStart(slider, 90, 120);
    });
    expect(onPreviewActiveChange).toHaveBeenLastCalledWith(true);

    await act(async () => {
      fireEvent.pointerUp(slider, { clientX: 90, pointerId: 1 });
    });
    expect(onPreviewActiveChange).toHaveBeenLastCalledWith(false);
  });

  it("shows a timestamp bubble with the dragged time while dragging", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // No bubble before a drag starts.
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);

    const bubble = document.querySelector("[data-testid='scrub-bubble']");
    expect(bubble).not.toBeNull();
    // 90s → "1:30"
    expect(bubble!.textContent).toContain("1:30");
  });

  it("drives the played fill from dragValue while dragging (no snap-back to currentTime)", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 10 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);

    // 90/120 = 75% — reflects the drag target, not the live currentTime (10).
    const played = document.querySelector("[data-testid='played-bar']") as HTMLElement;
    expect(played.style.width).toBe("75%");

    // A 4 Hz tick mid-drag must not pull the fill back to currentTime.
    (ref.current as HTMLVideoElement & { currentTime: number }).currentTime = 10;
    await act(async () => {
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });
    expect(played.style.width).toBe("75%");
  });

  it("hides the bubble after release", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);
    expect(document.querySelector("[data-testid='scrub-bubble']")).not.toBeNull();

    fireEvent.pointerUp(slider, { clientX: 90, pointerId: 1 });
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();
  });

  it("abandons an interrupted drag (pointercancel) without seeking", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);
    expect(document.querySelector("[data-testid='scrub-bubble']")).not.toBeNull();

    // Interrupted drag: bubble clears and NO seek is committed (no stuck knob).
    dragCancel(slider);
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();
    expect(onSeek).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// SC9 — No jump-back on release + authoritative `seeked` correction.
//
// Bug: releasing a drag flipped the display source from dragValue back to the
// React `currentTime` state, which is still the OLD position until the next
// timeupdate — so the knob/fill briefly snapped back (e.g. 1:00) before jumping
// to the released spot (4:00). The fix is two-part:
//   1. commitSeek optimistically sets local currentTime to dragValue, so the
//      fill stays put the instant the drag is released (no timeupdate needed).
//   2. A `seeked` subscription then mirrors the element's authoritative landed
//      position (which may differ from the request after a keyframe snap).
// ---------------------------------------------------------------------------

describe("Scrubber — no jump-back on release (SC9)", () => {
  it("keeps the played fill at the released position immediately (no snap-back)", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 10 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    // Drag to 90 and release. onSeek is a stub (does not write currentTime), and
    // NO timeupdate is dispatched — so the only thing that can hold the fill at
    // the released spot is commitSeek's optimistic local update.
    dragTo(slider, 90, 120);

    // 90/120 = 75%. Pre-fix this read 8.33% (stale currentTime=10) for a frame.
    const played = document.querySelector("[data-testid='played-bar']") as HTMLElement;
    expect(played.style.width).toBe("75%");
  });

  it("corrects to the element's real position when 'seeked' fires", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 10 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 90, 120);

    // The element lands slightly off the request (keyframe snap) at 84.
    (ref.current as HTMLVideoElement & { currentTime: number }).currentTime = 84;
    await act(async () => {
      ref.current!.dispatchEvent(new Event("seeked"));
    });

    // Bar now reflects the authoritative landed position (84/120 = 70%).
    const played = document.querySelector("[data-testid='played-bar']") as HTMLElement;
    expect(played.style.width).toBe("70%");
  });
});

// ---------------------------------------------------------------------------
// SC12 — Immediate fill update on `seeking` (Feature 1).
//
// When the user issues a seek that is NOT a drag (keyboard, skip button, an
// external seek), the played fill should jump to the target the instant the
// seek is assigned, instead of waiting for the deferred `timeupdate`. The
// Scrubber subscribes to `seeking` and reads video.currentTime. No `timeupdate`
// is dispatched here — the only thing that can move the fill is `seeking`.
// (While dragging the fill is driven by dragValue, so this masks correctly —
// covered by SC8.)
// ---------------------------------------------------------------------------

describe("Scrubber — immediate fill on seeking (SC12)", () => {
  it("moves the played fill on `seeking` before any timeupdate", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // Assign a seek target and fire ONLY `seeking`.
    (ref.current as HTMLVideoElement & { currentTime: number }).currentTime = 84;
    await act(async () => {
      ref.current!.dispatchEvent(new Event("seeking"));
    });

    // 84 / 120 = 70%.
    const played = document.querySelector("[data-testid='played-bar']") as HTMLElement;
    expect(played.style.width).toBe("70%");
  });
});

// ---------------------------------------------------------------------------
// SC13 — Pause-while-dragging the scrubber (Feature 2).
//
// Dragging the scrubber (a POINTER/touch gesture) on a playing video should
// pause the background so it stops advancing while the user picks a target, then
// resume on release — but ONLY if it was playing when the drag began. The
// gesture is scoped to pointer drags: keyboard/button seeks must NOT pause.
//
// The Scrubber owns the wasPlaying decision and calls two callbacks:
//   onScrubPause  → wired to controls.pause in ControlBar
//   onScrubResume → wired to controls.play  in ControlBar
// A `pointerdown`/`touchstart` marks the gesture as a pointer drag; the capture
// reads video.paused (overridden via buildVideoRef's `paused` option).
// ---------------------------------------------------------------------------

describe("Scrubber — pause while dragging (SC13)", () => {
  it("pauses a playing video on pointer drag and resumes on release", async () => {
    const onSeek = vi.fn();
    const onScrubPause = vi.fn();
    const onScrubResume = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={onSeek}
        onScrubPause={onScrubPause}
        onScrubResume={onScrubResume}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });

    // Pointer drag begins → pause once; not resumed yet.
    dragStart(slider, 90, 120);
    expect(onScrubPause).toHaveBeenCalledTimes(1);
    expect(onScrubResume).not.toHaveBeenCalled();

    // Release → seek committed AND resume fires once.
    fireEvent.pointerUp(slider, { clientX: 90, pointerId: 1 });
    expect(onSeek).toHaveBeenCalledWith(90);
    expect(onScrubResume).toHaveBeenCalledTimes(1);
  });

  it("does not pause or resume when the video was already paused", async () => {
    const onSeek = vi.fn();
    const onScrubPause = vi.fn();
    const onScrubResume = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: true });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={onSeek}
        onScrubPause={onScrubPause}
        onScrubResume={onScrubResume}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 90, 120);

    expect(onSeek).toHaveBeenCalledWith(90);
    expect(onScrubPause).not.toHaveBeenCalled();
    expect(onScrubResume).not.toHaveBeenCalled();
  });

  // Keyboard seeking is global-only (course-player) post-rebuild — see
  // ios-drag-seek-custom-scrubber-decisions C4. The former "does NOT pause on a
  // keyboard seek" test asserted a scrubber-owned keyboard commit, which no
  // longer exists (the div has no key handler), so it is removed here.

  it("resumes WITHOUT seeking when the drag is cancelled", async () => {
    const onSeek = vi.fn();
    const onScrubPause = vi.fn();
    const onScrubResume = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={onSeek}
        onScrubPause={onScrubPause}
        onScrubResume={onScrubResume}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);
    dragCancel(slider);

    expect(onScrubPause).toHaveBeenCalledTimes(1);
    expect(onScrubResume).toHaveBeenCalledTimes(1);
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("pauses only once across many drag ticks", async () => {
    const onScrubPause = vi.fn();
    const onScrubResume = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onScrubPause={onScrubPause}
        onScrubResume={onScrubResume}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 20, 120);
    fireEvent.pointerMove(slider, { clientX: 40, pointerId: 1 });
    fireEvent.pointerMove(slider, { clientX: 60, pointerId: 1 });
    expect(onScrubPause).toHaveBeenCalledTimes(1);

    fireEvent.pointerUp(slider, { clientX: 60, pointerId: 1 });
    expect(onScrubResume).toHaveBeenCalledTimes(1);
  });

  it("works without the pause/resume callbacks wired (fail-soft)", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(() => {
      dragTo(slider, 90, 120);
    }).not.toThrow();
    expect(onSeek).toHaveBeenCalledWith(90);
  });
});

// ---------------------------------------------------------------------------
// SC14 — Bar readout preview (readout follows the drag).
//
// During a drag the floating scrub-bubble shows the drag target while the
// bottom-bar "M:SS / M:SS" readout shows the stale playback position — two
// numbers that disagree and read as a bug. The Scrubber lifts the drag value
// out via an optional onScrubPreview(time | null) callback; ControlBar feeds it
// back to TimeReadout as previewTime so the bar's LEFT value follows the drag.
//
// Emission contract:
//   - every onChange tick (pointer, touch, AND keyboard) → onScrubPreview(value)
//   - hover does NOT emit (hover is pointermove on the track, not onChange) —
//     bubble-only, matching YouTube/Vimeo. (Covered implicitly: SC10 hovers
//     never wire onScrubPreview.)
//   - commit (release): preview stays STICKY at the released value (no null on
//     pointerUp) to bridge the gap until the seek lands, then clears to null on
//     the FIRST video event after the seek (timeupdate OR seeked).
//   - cancel: clears to null immediately (no seek committed).
//   - fail-soft: absent prop → no throw.
// ---------------------------------------------------------------------------

describe("Scrubber — bar readout preview (SC14)", () => {
  it("emits onScrubPreview with the dragged value on each pointer-drag tick", async () => {
    const onScrubPreview = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} onScrubPreview={onScrubPreview} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 20, 120);
    fireEvent.pointerMove(slider, { clientX: 40, pointerId: 1 });

    expect(onScrubPreview).toHaveBeenCalledWith(20);
    expect(onScrubPreview).toHaveBeenCalledWith(40);
  });

  // Keyboard seeking is global-only (course-player) post-rebuild — see
  // ios-drag-seek-custom-scrubber-decisions C4. The former "emits onScrubPreview
  // on a keyboard change too" test is removed (the scrubber no longer emits a
  // preview for keyboard seeks).

  it("keeps the preview sticky on commit (released value, not null), then clears on seeked", async () => {
    const onScrubPreview = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} onScrubPreview={onScrubPreview} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 90, 120);

    // Release must NOT clear the preview — the last emitted value is the
    // released target (90), holding the readout steady until the seek lands.
    expect(onScrubPreview.mock.calls.at(-1)).toEqual([90]);

    onScrubPreview.mockClear();

    // First `seeked` after the seek clears the preview (back to video-driven).
    (ref.current as HTMLVideoElement & { currentTime: number }).currentTime = 90;
    await act(async () => {
      ref.current!.dispatchEvent(new Event("seeked"));
    });

    expect(onScrubPreview).toHaveBeenCalledWith(null);
  });

  it("clears the sticky preview on the first timeupdate when seeked never fires", async () => {
    const onScrubPreview = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} onScrubPreview={onScrubPreview} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 90, 120);

    onScrubPreview.mockClear();

    // No `seeked` — only a `timeupdate` arrives (e.g. seek into buffered range).
    await act(async () => {
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    expect(onScrubPreview).toHaveBeenCalledWith(null);
  });

  it("clears the preview to null immediately on cancel (no seek committed)", async () => {
    const onScrubPreview = vi.fn();
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={onSeek}
        onScrubPreview={onScrubPreview}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);
    dragCancel(slider);

    // Cancel clears straight to null and commits no seek.
    expect(onScrubPreview.mock.calls.at(-1)).toEqual([null]);
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("does not clear a cancelled preview again on the next video event", async () => {
    const onScrubPreview = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} onScrubPreview={onScrubPreview} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);
    dragCancel(slider);

    onScrubPreview.mockClear();

    // Cancel already cleared the preview — a later timeupdate must NOT re-emit
    // a stray null (no pending clear left over from a cancelled gesture).
    await act(async () => {
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    expect(onScrubPreview).not.toHaveBeenCalled();
  });

  it("works without onScrubPreview wired (fail-soft)", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(() => {
      dragTo(slider, 90, 120);
      ref.current!.dispatchEvent(new Event("seeked"));
    }).not.toThrow();
    expect(onSeek).toHaveBeenCalledWith(90);
  });
});

// ---------------------------------------------------------------------------
// SC5 — disabled prop disables the range input.
// ---------------------------------------------------------------------------

describe("Scrubber — disabled state (SC5)", () => {
  it("disables the range input when disabled=true", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} disabled={true} />);
    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(slider).toHaveAttribute("aria-disabled", "true");
    expect(slider).toHaveAttribute("tabindex", "-1");
  });

  it("does not disable the range input when disabled is omitted", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(slider).not.toHaveAttribute("aria-disabled");
    expect(slider).toHaveAttribute("tabindex", "0");
  });

  it("does not disable the range input when disabled=false", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} disabled={false} />);
    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(slider).not.toHaveAttribute("aria-disabled");
    expect(slider).toHaveAttribute("tabindex", "0");
  });
});

// ---------------------------------------------------------------------------
// SC7 — Touch hit-area gate (D8) + desktop forgiving hit area.
//
// On ANY touch device (phone AND iPad/wide-touch) the transparent slider hit
// zone grows vertically to h-5 (20px) so a finger can grab the otherwise-4px
// track. This is gated on isTouch alone — deliberately NOT behind the
// @max-[480px]/player phone query, since fat-finger hit-testing is just as hard
// on a roomy iPad as on a phone.
//
// A non-touch (precise) pointer gets a smaller forgiving band: h-3 (12px) so the
// mouse doesn't have to pixel-hunt the 4px bar, paired with -my-1 (−8px) so the
// extra height overflows symmetrically above/below the centered track and the
// bar's visible position + the control-bar height stay pixel-identical to before
// (no layout shift — the -my-1 is the entire "nothing visibly moves" guarantee).
// The VISIBLE track + knob enlargement below stays phone-only, so iPad's bar
// still looks 4px — only the hit area widens.
// ---------------------------------------------------------------------------

describe("Scrubber — touch hit-area gate (SC7)", () => {
  const HIT = "h-5";
  const SLIM = "h-3";
  // -my-1 absorbs the desktop hit zone's extra height so nothing visibly moves;
  // it must be present on the desktop branch and absent on the touch branch.
  const ABSORB = "-my-1";
  // On a phone player (no hover state) the VISIBLE track + knob render at the
  // hover size by default — this stays behind the phone-width container query,
  // so an iPad keeps the slim 4px bar (only the hit area above is widened).
  const TRACK_BIG = "@max-[480px]/player:h-1.5";
  const KNOB_BIG = "@max-[480px]/player:h-[17px]";

  it("adds the enlarged hit-area class on any touch device (isTouch=true)", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} isTouch={true} />);
    const cls = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel }).className;
    expect(cls).toContain(HIT);
    // The slim desktop target is replaced, not stacked alongside (avoids the
    // h-3/h-5 same-specificity ordering ambiguity).
    expect(cls).not.toContain(SLIM);
    // The desktop-only absorb margin must not leak onto the touch branch — touch
    // intentionally takes its full 20px of layout height.
    expect(cls).not.toContain(ABSORB);
  });

  it("uses the slim forgiving hit-area target when isTouch is false/omitted", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    const cls = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel }).className;
    expect(cls).toContain(SLIM);
    expect(cls).not.toContain(HIT);
    // The 12px band overflows symmetrically so the visible bar stays put.
    expect(cls).toContain(ABSORB);
  });

  // The visible track's HEIGHT is owned by the outer sizing wrapper: played-bar
  // lives inside the inset-0 mask rail (chapter-gap-rail), whose parent is the
  // height-bearing wrapper. So "the track" for sizing is two levels up.
  it("enlarges the visible track + knob to the hover size on a phone player (isTouch=true)", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} isTouch={true} />);
    const track = document.querySelector("[data-testid='played-bar']")!
      .parentElement!.parentElement as HTMLElement;
    const knob = document.querySelector("[data-testid='scrub-knob']") as HTMLElement;
    expect(track.className).toContain(TRACK_BIG);
    expect(knob.className).toContain(KNOB_BIG);
  });

  it("omits the track + knob enlarge classes when isTouch is false/omitted", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    const track = document.querySelector("[data-testid='played-bar']")!
      .parentElement!.parentElement as HTMLElement;
    const knob = document.querySelector("[data-testid='scrub-knob']") as HTMLElement;
    expect(track.className).not.toContain(TRACK_BIG);
    expect(knob.className).not.toContain(KNOB_BIG);
  });
});

// ---------------------------------------------------------------------------
// SC6 — Cleanup: event listeners removed on unmount.
// ---------------------------------------------------------------------------

describe("Scrubber — cleanup (SC6)", () => {
  it("removes event listeners on unmount (no stale-closure errors)", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 10 });
    const { unmount } = render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    // Should not throw when unmounting.
    expect(() => unmount()).not.toThrow();

    // Dispatching after unmount should not cause any errors.
    expect(() => {
      ref.current!.dispatchEvent(new Event("timeupdate"));
    }).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// SC10 — Seek preview thumbnails (hover + drag).
//
// The Scrubber exposes an optional `thumbnailFor` prop: a resolver that maps
// playback time → frame URL (or null). The Scrubber stays format-agnostic —
// it never knows about Bunny, VTT, or sprites. When the prop is absent or the
// resolver returns null the component fails soft: shows a timestamp-only card.
//
// Desktop hover: pointerMove on the track div updates hoverState via a
// rAF-throttled update (coalesces rapid moves into ≤1 state update per frame).
// Touch drag path: card rides the knob driven by isDragging / dragValue.
// Dragging takes precedence over hover.
//
// jsdom stubs:
//   getBoundingClientRect → { left:0, width:200 } so clientX / 200 = pct.
//   requestAnimationFrame → synchronous so throttled update flushes in act().
//   cancelAnimationFrame → no-op.
// ---------------------------------------------------------------------------

describe("Scrubber — seek preview thumbnails (SC10)", () => {
  beforeEach(() => {
    // Reset the FakeImage registry for each test.
    scrubbingCreatedImages = [];
    // Install FakeImage as the global Image constructor so useHeldThumbnail's
    // decode() calls are controllable — tests resolve them explicitly inside act().
    vi.stubGlobal("Image", FakeImageForScrubber);

    // jsdom returns zeros for all layout measurements. Stub to give the track
    // div a width of 200 so that clientX maps to a predictable percentage:
    //   clientX=100 → pct=0.5, duration=120 → time=60s.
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

    // Make rAF synchronous so the throttled hoverState update flushes within
    // the act() call in each test, without needing fake timers.
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    vi.stubGlobal("cancelAnimationFrame", (_id: number) => {});
  });

  afterEach(() => {
    // Restore global stubs (vi.restoreAllMocks in the outer afterEach handles
    // the getBoundingClientRect spy; this handles the global stubs including Image).
    vi.unstubAllGlobals();
  });

  /** Convenience: grab the track div (direct parent of played-bar). */
  function getTrack(): HTMLElement {
    return document.querySelector("[data-testid='played-bar']")!
      .parentElement as HTMLElement;
  }

  // SC10-A — hover with a resolver that returns a ThumbnailFrame: CSS-cropped div and caption show.
  it("SC10-A: shows scrub-thumb div with CSS crop and timestamp caption when thumbnailFor returns a frame", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    // Fixed frame with non-zero x/y so we can assert exact background-position math:
    //   scale = 160/300; bgPos = -300*(160/300)px -337.5*(160/300)px = -160px -180px
    //   bgSize = 6*300*(160/300)px  6*168.75*(160/300)px               = 960px 540px
    const frame: ThumbnailFrame = {
      url: "https://cdn.example.com/seek/_1.jpg",
      x: 300, y: 337.5, w: 300, h: 168.75,
    };
    const thumbnailFor = (_t: number): ThumbnailFrame => frame;

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} thumbnailFor={thumbnailFor} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // Hover at clientX=100 over width=200 → pct=0.5 → time=60s.
    await act(async () => {
      fireEvent.pointerMove(getTrack(), { clientX: 100 });
    });

    // useHeldThumbnail decodes the sheet before swapping — resolve FakeImage decode
    // so the displayed frame updates and scrub-thumb becomes visible.
    await act(async () => {
      const img = scrubbingCreatedImages.find(
        (i) => i.src === "https://cdn.example.com/seek/_1.jpg",
      );
      expect(img).toBeDefined();
      img!.resolveDecodeInternal();
    });

    const thumb = document.querySelector("[data-testid='scrub-thumb']") as HTMLElement | null;
    expect(thumb).not.toBeNull();
    expect(thumb!.style.backgroundImage).toContain("seek/_1.jpg");
    expect(thumb!.style.backgroundPosition).toBe("-160px -180px");
    expect(thumb!.style.backgroundSize).toBe("960px 540px");

    const bubble = document.querySelector("[data-testid='scrub-bubble']");
    expect(bubble).not.toBeNull();
    expect(bubble!.textContent).toContain("1:00");
  });

  // SC10-B — hover with no resolver: timestamp-only bubble, no img.
  it("SC10-B: shows timestamp-only scrub-bubble (no img) when thumbnailFor is omitted", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    // No thumbnailFor prop — fail-soft path.
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    await act(async () => {
      fireEvent.pointerMove(getTrack(), { clientX: 100 });
    });

    // No thumbnail img.
    expect(document.querySelector("[data-testid='scrub-thumb']")).toBeNull();

    // Timestamp bubble still shows.
    const bubble = document.querySelector("[data-testid='scrub-bubble']");
    expect(bubble).not.toBeNull();
    expect(bubble!.textContent).toContain("1:00");
  });

  // SC10-C — hover with resolver returning null: timestamp-only bubble, no img.
  it("SC10-C: shows timestamp-only scrub-bubble (no img) when thumbnailFor returns null", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    const thumbnailFor = (_t: number): ThumbnailFrame | null => null;

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} thumbnailFor={thumbnailFor} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    await act(async () => {
      fireEvent.pointerMove(getTrack(), { clientX: 100 });
    });

    expect(document.querySelector("[data-testid='scrub-thumb']")).toBeNull();
    const bubble = document.querySelector("[data-testid='scrub-bubble']");
    expect(bubble).not.toBeNull();
    expect(bubble!.textContent).toContain("1:00");
  });

  // SC10-D — pointer-leave clears the entire preview card.
  it("SC10-D: pointer-leave clears the preview card (no bubble, no img)", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    const thumbnailFor = (_t: number): ThumbnailFrame => ({
      url: "https://cdn.example.com/thumb.jpg",
      x: 0, y: 0, w: 300, h: 168.75,
    });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} thumbnailFor={thumbnailFor} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // Show the card. pointermove bubbles from the rail up to the slider's
    // onPointerMove (which sets hover state).
    await act(async () => {
      fireEvent.pointerMove(getTrack(), { clientX: 100 });
    });
    expect(document.querySelector("[data-testid='scrub-bubble']")).not.toBeNull();

    // Leave the SLIDER → card must disappear. onPointerLeave lives on the outer
    // slider (the element that owns onPointerMove), not the inner rail — see SC10-F.
    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    await act(async () => {
      fireEvent.pointerLeave(slider);
    });
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();
    expect(document.querySelector("[data-testid='scrub-thumb']")).toBeNull();
  });

  // NOTE (Bug 2): the real defect was that onPointerLeave (clears hover) sat on
  // the inner 4px rail while onPointerMove (sets hover) is on the outer slider,
  // whose hit area grows to 20px on touch-capable devices — so a pointer exiting
  // upward through the gap above the rail never fired leave and the card stuck.
  // The fix moves onPointerLeave onto the slider (SC10-D now leaves via the
  // slider). The geometric "exit through the gap" path is NOT reproducible under
  // jsdom (no layout; React synthesizes enter/leave by DOM containment, so a
  // leave dispatched on the rail still reaches the slider handler) — so there is
  // no honest unit test that distinguishes slider-vs-rail placement. The real
  // guard is SC10-D + the code comment + the pending real-device pass.

  // SC10-G (Bug 1) — a drag that escapes the window (lostpointercapture) tears
  // the preview card down and commits no seek. setPointerCapture means a normal
  // pointerup is delivered elsewhere when the window blurs, so handlePointerUp
  // never runs; lostpointercapture is the only signal that the gesture ended.
  it("SC10-G: lostpointercapture during a drag clears the card and commits no seek (Bug 1)", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    const thumbnailFor = (_t: number): ThumbnailFrame => ({
      url: "https://cdn.example.com/thumb.jpg",
      x: 0, y: 0, w: 300, h: 168.75,
    });

    render(<Scrubber videoRef={ref} onSeek={onSeek} thumbnailFor={thumbnailFor} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    // Drag without releasing — card is up (drag path).
    await act(async () => {
      dragStart(slider, 90, 120);
    });
    expect(document.querySelector("[data-testid='scrub-bubble']")).not.toBeNull();

    // Window blur releases capture → lostpointercapture, no pointerup.
    await act(async () => {
      fireEvent.lostPointerCapture(slider, { pointerId: 1 });
    });

    // Card gone, and the abandoned drag committed no seek (matches the existing
    // "clicking outside cancels the drag" behaviour).
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();
    expect(document.querySelector("[data-testid='scrub-thumb']")).toBeNull();
    expect(onSeek).not.toHaveBeenCalled();
  });

  // SC10-H (Bug 1 guard) — lostpointercapture AFTER a normal commit must no-op.
  // A real pointerup also releases capture and fires lostpointercapture; the
  // pointerDragRef guard makes it a no-op so it cannot re-cancel and clobber the
  // commit's sticky-preview-until-seek-lands logic.
  it("SC10-H: lostpointercapture after a committed seek does not re-clear (Bug 1 guard)", async () => {
    const onSeek = vi.fn();
    const onScrubPreview = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={onSeek}
        onScrubPreview={onScrubPreview}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    await act(async () => {
      dragTo(slider, 90, 120); // full drag + pointerUp → commitSeek
    });
    expect(onSeek).toHaveBeenCalledWith(90);
    // Commit holds the preview sticky at 90 (not null) until the seek lands.
    expect(onScrubPreview.mock.calls.at(-1)).toEqual([90]);

    onScrubPreview.mockClear();

    // The pointerup already released capture; the trailing lostpointercapture
    // must no-op (pointerDragRef is false) — no stray null preview emit.
    await act(async () => {
      fireEvent.lostPointerCapture(slider, { pointerId: 1 });
    });
    expect(onScrubPreview).not.toHaveBeenCalled();
  });

  // SC10-E — drag (touch path): card shows thumbnail + caption; release hides it.
  it("SC10-E: drag shows thumbnail card with correct time; release hides card", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    const thumbnailFor = (t: number): ThumbnailFrame => ({
      url: `https://cdn.example.com/frame-${Math.round(t)}.jpg`,
      x: 0, y: 0, w: 300, h: 168.75,
    });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} thumbnailFor={thumbnailFor} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });

    // Drag to 90s (simulates touch drag — no pointerMove on track needed).
    await act(async () => {
      dragStart(slider, 90, 120);
    });

    // The card wrapper and timestamp caption are immediately visible (activePreview !== null).
    // scrub-thumb only appears after the FakeImage decode resolves — resolve it now.
    await act(async () => {
      const img = scrubbingCreatedImages.find((i) =>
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

    const bubble = document.querySelector("[data-testid='scrub-bubble']");
    expect(bubble).not.toBeNull();
    // 90s → "1:30"
    expect(bubble!.textContent).toContain("1:30");

    // Release → card gone (active:false clears displayed).
    fireEvent.pointerUp(slider, { clientX: 90, pointerId: 1 });
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();
    expect(document.querySelector("[data-testid='scrub-thumb']")).toBeNull();
  });

  // SC10-G — prefetchUrlsFor prop warms neighbor sheets via FakeImage.
  it("SC10-G: prefetchUrlsFor prop causes neighbor sheets to be prefetched during hover", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    const frame: ThumbnailFrame = {
      url: "https://cdn.example.com/seek/_1.jpg",
      x: 0, y: 0, w: 300, h: 168.75,
    };
    const thumbnailFor = (_t: number): ThumbnailFrame => frame;
    const neighborUrls = [
      "https://cdn.example.com/seek/_0.jpg",
      "https://cdn.example.com/seek/_2.jpg",
    ];
    const prefetchUrlsFor = (_t: number): string[] => neighborUrls;

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        thumbnailFor={thumbnailFor}
        prefetchUrlsFor={prefetchUrlsFor}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // Hover to activate the preview — this triggers prefetch via useHeldThumbnail.
    await act(async () => {
      fireEvent.pointerMove(getTrack(), { clientX: 100 });
    });

    // Both neighbor URLs must have warming Images in the registry.
    const srcs = scrubbingCreatedImages.map((i) => i.src);
    expect(srcs).toContain("https://cdn.example.com/seek/_0.jpg");
    expect(srcs).toContain("https://cdn.example.com/seek/_2.jpg");

    // D3: speculative prefetch images must use low fetchPriority so they don't
    // contend with HLS media segments.
    const prefetched = scrubbingCreatedImages.filter(
      (i) =>
        i.src === "https://cdn.example.com/seek/_0.jpg" ||
        i.src === "https://cdn.example.com/seek/_2.jpg",
    );
    expect(prefetched.length).toBeGreaterThan(0);
    for (const i of prefetched) {
      expect(i.fetchPriority).toBe("low");
    }

    // The on-demand hover image (the frame the user is actively scrubbing to)
    // must stay at default priority — never downgraded.
    const onDemand = scrubbingCreatedImages.find(
      (i) => i.src === "https://cdn.example.com/seek/_1.jpg",
    );
    expect(onDemand).toBeDefined();
    expect(onDemand!.fetchPriority).toBe("");

    // Hovering again with the same URLs must NOT create duplicate Images (Set dedup).
    const countAfter = scrubbingCreatedImages.filter(
      (i) =>
        i.src === "https://cdn.example.com/seek/_0.jpg" ||
        i.src === "https://cdn.example.com/seek/_2.jpg",
    ).length;
    await act(async () => {
      fireEvent.pointerMove(getTrack(), { clientX: 101 });
    });
    const countAfterSecondMove = scrubbingCreatedImages.filter(
      (i) =>
        i.src === "https://cdn.example.com/seek/_0.jpg" ||
        i.src === "https://cdn.example.com/seek/_2.jpg",
    ).length;
    expect(countAfterSecondMove).toBe(countAfter);
  });

  // SC10-G-2 — D5 connection gating: no speculative prefetch on a constrained
  // connection (2g), but the on-demand hover image still loads.
  it("SC10-G-2: skips prefetch on a 2g connection while on-demand image still loads", async () => {
    // Stub navigator.connection to a constrained class. The scrubber reads it
    // via readConnection() at the prefetch call site; shouldPrefetchThumbnails
    // then yields [] so no neighbor sheets are warmed. Restore afterward so
    // sibling tests (which rely on the API being absent) are unaffected.
    const original = Object.getOwnPropertyDescriptor(navigator, "connection");
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: { effectiveType: "2g" },
    });
    try {
      const ref = buildVideoRef({ duration: 120, currentTime: 0 });
      const frame: ThumbnailFrame = {
        url: "https://cdn.example.com/seek/_1.jpg",
        x: 0, y: 0, w: 300, h: 168.75,
      };
      const thumbnailFor = (_t: number): ThumbnailFrame => frame;
      const neighborUrls = [
        "https://cdn.example.com/seek/_0.jpg",
        "https://cdn.example.com/seek/_2.jpg",
      ];
      const prefetchUrlsFor = (_t: number): string[] => neighborUrls;

      render(
        <Scrubber
          videoRef={ref}
          onSeek={vi.fn()}
          thumbnailFor={thumbnailFor}
          prefetchUrlsFor={prefetchUrlsFor}
        />,
      );
      await act(async () => {
        ref.current!.dispatchEvent(new Event("loadedmetadata"));
      });
      await act(async () => {
        fireEvent.pointerMove(getTrack(), { clientX: 100 });
      });

      const srcs = scrubbingCreatedImages.map((i) => i.src);
      // Neighbor (speculative) sheets must NOT be warmed on a 2g connection.
      expect(srcs).not.toContain("https://cdn.example.com/seek/_0.jpg");
      expect(srcs).not.toContain("https://cdn.example.com/seek/_2.jpg");
      // The on-demand hover frame still loads — connection gating never touches it.
      expect(srcs).toContain("https://cdn.example.com/seek/_1.jpg");
    } finally {
      if (original) {
        Object.defineProperty(navigator, "connection", original);
      } else {
        delete (navigator as { connection?: unknown }).connection;
      }
    }
  });

  // SC10-F — img src matches resolver output at two different hover positions.
  it("SC10-F: img src correctly reflects the resolver output at each hover position", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    const thumbnailFor = (t: number): ThumbnailFrame => ({
      url: `https://cdn.example.com/f-${Math.round(t)}.jpg`,
      x: 0, y: 0, w: 300, h: 168.75,
    });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} thumbnailFor={thumbnailFor} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const track = getTrack();

    // Hover at 50% (clientX=100, width=200, duration=120) → time=60.
    await act(async () => {
      fireEvent.pointerMove(track, { clientX: 100 });
    });
    // Resolve the decode for f-60.jpg so displayed updates.
    await act(async () => {
      const img = scrubbingCreatedImages.find((i) => i.src.includes("f-60.jpg"));
      expect(img).toBeDefined();
      img!.resolveDecodeInternal();
    });
    let thumb = document.querySelector(
      "[data-testid='scrub-thumb']",
    ) as HTMLElement;
    expect(thumb.style.backgroundImage).toContain("f-60.jpg");

    // Hover at 25% (clientX=50) → time=30. Different URL → new sheet → decode-then-swap.
    await act(async () => {
      fireEvent.pointerMove(track, { clientX: 50 });
    });
    // Resolve the decode for f-30.jpg; hold-last keeps showing f-60.jpg until swap.
    await act(async () => {
      const img = scrubbingCreatedImages.find((i) => i.src.includes("f-30.jpg"));
      expect(img).toBeDefined();
      img!.resolveDecodeInternal();
    });
    thumb = document.querySelector(
      "[data-testid='scrub-thumb']",
    ) as HTMLElement;
    expect(thumb.style.backgroundImage).toContain("f-30.jpg");
  });

  // -------------------------------------------------------------------------
  // SC10-I — Cold-start reserved skeleton (no layout jump when the image pops in).
  //
  // Geometry (w/h) is known synchronously from the resolver, but img.decode()
  // is async. Before this fix a cold card showed the timestamp caption alone,
  // then GREW when the decoded image arrived — a layout jump. Now the thumbnail
  // box is reserved at its final size immediately (from requestedFrame.w/h) and
  // a quiet skeleton fills it until the decoded crop hard-swaps in. Only the
  // very first hover per sheet is "cold"; hold-last covers the rest.
  // -------------------------------------------------------------------------

  // SC10-I-1 — cold hover reserves the box + shows a skeleton; scrub-thumb absent until decode.
  it("SC10-I-1: cold hover shows a reserved skeleton box (no scrub-thumb) before decode", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    const frame: ThumbnailFrame = {
      url: "https://cdn.example.com/seek/_1.jpg",
      x: 0, y: 0, w: 300, h: 168.75,
    };
    const thumbnailFor = (_t: number): ThumbnailFrame => frame;

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} thumbnailFor={thumbnailFor} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // Hover but do NOT resolve the FakeImage decode → displayed stays null (cold).
    await act(async () => {
      fireEvent.pointerMove(getTrack(), { clientX: 100 });
    });

    // Skeleton present, decoded image absent.
    expect(
      document.querySelector("[data-testid='scrub-thumb-skeleton']"),
    ).not.toBeNull();
    expect(document.querySelector("[data-testid='scrub-thumb']")).toBeNull();

    // Box reserved at the final size: h = 168.75 × (160/300) = 90px.
    const box = document.querySelector(
      "[data-testid='scrub-thumb-box']",
    ) as HTMLElement | null;
    expect(box).not.toBeNull();
    expect(box!.style.height).toBe("90px");

    // Timestamp caption still shows beneath the reserved box.
    expect(
      document.querySelector("[data-testid='scrub-bubble']")!.textContent,
    ).toContain("1:00");
  });

  // SC10-I-2 — box height is identical before and after decode (the no-jump guarantee).
  it("SC10-I-2: reserved box keeps the same height when the decoded image swaps in", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    const frame: ThumbnailFrame = {
      url: "https://cdn.example.com/seek/_1.jpg",
      x: 0, y: 0, w: 300, h: 168.75,
    };
    const thumbnailFor = (_t: number): ThumbnailFrame => frame;

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} thumbnailFor={thumbnailFor} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    await act(async () => {
      fireEvent.pointerMove(getTrack(), { clientX: 100 });
    });
    const heightBefore = (
      document.querySelector("[data-testid='scrub-thumb-box']") as HTMLElement
    ).style.height;

    // Resolve decode → decoded crop swaps in.
    await act(async () => {
      const img = scrubbingCreatedImages.find((i) => i.src === frame.url);
      expect(img).toBeDefined();
      img!.resolveDecodeInternal();
    });

    const heightAfter = (
      document.querySelector("[data-testid='scrub-thumb-box']") as HTMLElement
    ).style.height;
    expect(heightAfter).toBe(heightBefore);

    // Hard swap: skeleton gone, decoded crop shown.
    expect(
      document.querySelector("[data-testid='scrub-thumb-skeleton']"),
    ).toBeNull();
    expect(document.querySelector("[data-testid='scrub-thumb']")).not.toBeNull();
  });

  // SC10-I-3 — fail-soft: no frame available → no box, no skeleton (timestamp-only).
  it("SC10-I-3: renders no skeleton box when thumbnailFor returns null", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    const thumbnailFor = (_t: number): ThumbnailFrame | null => null;

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} thumbnailFor={thumbnailFor} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    await act(async () => {
      fireEvent.pointerMove(getTrack(), { clientX: 100 });
    });

    expect(document.querySelector("[data-testid='scrub-thumb-box']")).toBeNull();
    expect(
      document.querySelector("[data-testid='scrub-thumb-skeleton']"),
    ).toBeNull();
    expect(document.querySelector("[data-testid='scrub-bubble']")).not.toBeNull();
  });

});

// ---------------------------------------------------------------------------
// SC10-H — Edge clamping (YouTube-style).
//
// The preview card is centered via -translate-x-1/2, so a bare `left: pct%`
// lets it hang half off-frame near the track ends. previewCardLeft() wraps the
// percentage in a CSS clamp() so the card's edge pins to the track end instead.
//
// Tested as a pure string (not via the rendered DOM) because jsdom's CSS parser
// drops clamp() from the `left` property — style.left reads back as '' there,
// though the value applies correctly in a real browser.
// ---------------------------------------------------------------------------

describe("Scrubber — preview card edge clamping (SC10-H)", () => {
  it("pins the left edge to the track start at pct=0 (no off-frame overflow)", () => {
    expect(previewCardLeft(0)).toBe("clamp(80px, 0%, calc(100% - 80px))");
  });

  it("pins the right edge to the track end at pct=100", () => {
    expect(previewCardLeft(100)).toBe("clamp(80px, 100%, calc(100% - 80px))");
  });

  it("follows the cursor unclamped in the middle of the track", () => {
    // Mid-track the clamp is a pass-through: 50% sits between the 80px bounds,
    // so the card tracks the pointer exactly as before.
    expect(previewCardLeft(50)).toBe("clamp(80px, 50%, calc(100% - 80px))");
  });
});

// ---------------------------------------------------------------------------
// SC15 — Scrubbing signal (suppress the center ▶ during a scrub gesture).
//
// Pause-on-scrub (SC13) pauses a playing video while the user drags, which makes
// the play state mirror flip to paused — and the center ▶ button (driven by
// !isPlaying) pops up over the thumbnail preview mid-drag. The Scrubber lifts a
// `scrubbing` boolean out via onScrubbingChange so the parent can suppress the
// center button for the whole gesture: showPlayButton = !isPlaying && !scrubbing.
//
// Emission contract:
//   - pointer/touch drag start (in beginScrub) → onScrubbingChange(true),
//     regardless of whether the video was playing OR paused when grabbed.
//   - keyboard seeks NEVER emit (no pointerdown → not a pointer drag → no pause,
//     so there is no button to suppress).
//   - was-PAUSED gesture → clear (false) immediately on release/cancel (no resume
//     to wait for).
//   - was-PLAYING gesture → HOLD true through the resume to avoid a release-flash
//     (the window between release and the `play` event where isPlaying is still
//     false); clear (false) on the first `play`/`playing` event after resume.
//   - fail-soft: absent prop → no throw.
// ---------------------------------------------------------------------------

describe("Scrubber — scrubbing signal (SC15)", () => {
  it("emits scrubbing=true on a pointer-drag start when the video was playing", async () => {
    const onScrubbingChange = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onScrubbingChange={onScrubbingChange}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);

    expect(onScrubbingChange).toHaveBeenCalledWith(true);
  });

  it("emits scrubbing=true on a pointer-drag start even when the video was already paused", async () => {
    const onScrubbingChange = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: true });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onScrubbingChange={onScrubbingChange}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);

    expect(onScrubbingChange).toHaveBeenCalledWith(true);
  });

  it("does NOT emit on a keyboard seek (no pointer drag → no button to suppress)", async () => {
    const onScrubbingChange = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onScrubbingChange={onScrubbingChange}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    // Keyboard seek: change + keyUp, NO pointerdown.
    fireEvent.change(slider, { target: { value: "30" } });
    fireEvent.keyUp(slider, { key: "ArrowRight" });

    expect(onScrubbingChange).not.toHaveBeenCalled();
  });

  it("clears scrubbing=false immediately on release when the video was paused", async () => {
    const onScrubbingChange = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: true });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onScrubbingChange={onScrubbingChange}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);
    onScrubbingChange.mockClear();

    // Was paused → no resume to wait for → clear straight away on release.
    fireEvent.pointerUp(slider, { clientX: 90, pointerId: 1 });
    expect(onScrubbingChange).toHaveBeenCalledWith(false);
  });

  it("HOLDS scrubbing true on release when the video was playing, clearing only on the resume event", async () => {
    const onScrubbingChange = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onScrubbingChange={onScrubbingChange}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);
    onScrubbingChange.mockClear();

    // Release must NOT clear yet — holding suppression bridges the gap until the
    // video actually resumes, so the center ▶ never flashes for a frame.
    fireEvent.pointerUp(slider, { clientX: 90, pointerId: 1 });
    expect(onScrubbingChange).not.toHaveBeenCalled();

    // The resume `play` event clears it (batched with the parent's isPlaying→true).
    await act(async () => {
      ref.current!.dispatchEvent(new Event("play"));
    });
    expect(onScrubbingChange).toHaveBeenCalledWith(false);
  });

  it("clears the held scrubbing on `playing` too (buffered resume)", async () => {
    const onScrubbingChange = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onScrubbingChange={onScrubbingChange}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 90, 120);
    onScrubbingChange.mockClear();

    await act(async () => {
      ref.current!.dispatchEvent(new Event("playing"));
    });
    expect(onScrubbingChange).toHaveBeenCalledWith(false);
  });

  it("does NOT re-clear scrubbing on a later event after the held clear already fired", async () => {
    const onScrubbingChange = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onScrubbingChange={onScrubbingChange}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 90, 120);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("play"));
    });
    onScrubbingChange.mockClear();

    // A second resume event must NOT emit another stray false.
    await act(async () => {
      ref.current!.dispatchEvent(new Event("playing"));
    });
    expect(onScrubbingChange).not.toHaveBeenCalled();
  });

  it("holds through resume on cancel too when the video was playing", async () => {
    const onScrubbingChange = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onScrubbingChange={onScrubbingChange}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);
    onScrubbingChange.mockClear();

    // Cancel (interrupted drag) still resumes a was-playing video → hold + clear
    // on the resume, same as a normal release.
    dragCancel(slider);
    expect(onScrubbingChange).not.toHaveBeenCalled();

    await act(async () => {
      ref.current!.dispatchEvent(new Event("play"));
    });
    expect(onScrubbingChange).toHaveBeenCalledWith(false);
  });

  it("clears immediately on cancel when the video was paused", async () => {
    const onScrubbingChange = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: true });

    render(
      <Scrubber
        videoRef={ref}
        onSeek={vi.fn()}
        onScrubbingChange={onScrubbingChange}
      />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);
    onScrubbingChange.mockClear();

    dragCancel(slider);
    expect(onScrubbingChange).toHaveBeenCalledWith(false);
  });

  it("works without onScrubbingChange wired (fail-soft)", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0, paused: false });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(() => {
      dragTo(slider, 90, 120);
      ref.current!.dispatchEvent(new Event("play"));
    }).not.toThrow();
    expect(onSeek).toHaveBeenCalledWith(90);
  });
});

// ---------------------------------------------------------------------------
// SC16 — Pointer drag mechanics (custom role="slider" rebuild).
//
// The native <input type="range"> is replaced by a hand-rolled <div role="slider">
// driven by unified Pointer Events: pointerdown anywhere jumps to the pressed
// position and begins a drag; moves update the drag value; up commits a single
// seek (commit-on-release); pointercancel abandons without seeking. clientX maps
// to seconds via (clientX - rect.left)/rect.width * duration, so the dragTo/
// dragStart helpers mock the rect as {left:0, width:duration} for a 1:1 mapping.
// ---------------------------------------------------------------------------

describe("Scrubber — pointer drag mechanics (SC16)", () => {
  it("jumps to the pressed position and begins a drag on pointerdown anywhere", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    vi.spyOn(slider, "getBoundingClientRect").mockReturnValue({
      left: 0, width: 120, top: 0, right: 120, bottom: 4, height: 4,
      x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);

    // Press at clientX=30 over width=120 → 30/120 = 25% → 0:30.
    fireEvent.pointerDown(slider, { clientX: 30, pointerId: 1 });

    const played = document.querySelector("[data-testid='played-bar']") as HTMLElement;
    expect(played.style.width).toBe("25%");
    const bubble = document.querySelector("[data-testid='scrub-bubble']");
    expect(bubble).not.toBeNull();
    expect(bubble!.textContent).toContain("0:30");
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("commits a tap (down+up, no move) as a single seek", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 45, 120);

    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(45);
  });

  it("calls setPointerCapture with the pointerId on pointerdown", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    const cap = vi.fn();
    (slider as HTMLElement & { setPointerCapture: (id: number) => void }).setPointerCapture = cap;

    fireEvent.pointerDown(slider, { clientX: 0, pointerId: 7 });
    expect(cap).toHaveBeenCalledWith(7);
  });

  it("does not throw when setPointerCapture is absent (jsdom default)", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    // jsdom has no setPointerCapture — confirm the guard keeps pointerdown safe.
    expect(
      (slider as HTMLElement & { setPointerCapture?: unknown }).setPointerCapture,
    ).toBeUndefined();
    expect(() => {
      fireEvent.pointerDown(slider, { clientX: 30, pointerId: 1 });
    }).not.toThrow();
  });

  it("cancels an in-flight drag on pointercancel without seeking", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 120);
    dragCancel(slider);

    expect(onSeek).not.toHaveBeenCalled();
    // Fill returns to the live currentTime (0 → 0%) after the cancel.
    const played = document.querySelector("[data-testid='played-bar']") as HTMLElement;
    expect(played.style.width).toBe("0%");
  });
});

// ---------------------------------------------------------------------------
// SC17 — ARIA slider semantics.
//
// The hand-rolled div maintains role="slider" plus aria-valuemin/max/now and a
// human-readable aria-valuetext ("M:SS of M:SS"), so assistive tech can read and
// operate the seek position. aria-valuenow tracks the drag value while dragging.
// ---------------------------------------------------------------------------

describe("Scrubber — ARIA slider semantics (SC17)", () => {
  it("exposes role=slider with min/max/now", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 30 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(slider).toHaveAttribute("aria-valuemin", "0");
    expect(slider).toHaveAttribute("aria-valuemax", "120");
    expect(slider).toHaveAttribute("aria-valuenow", "30");
  });

  it("valuetext reads human time as 'M:SS จาก M:SS'", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 30 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    expect(slider.getAttribute("aria-valuetext")).toBe(
      `0:30 ${WATCH_COPY.scrubber.ofSeparator} 2:00`,
    );
  });

  it("aria-valuenow follows the drag", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 60, 120);
    expect(slider).toHaveAttribute("aria-valuenow", "60");
  });
});

// ---------------------------------------------------------------------------
// SC18 — Disabled pointer guard.
//
// When disabled the pointer handlers early-return: a pointerdown starts no drag,
// shows no preview card, and commits no seek.
// ---------------------------------------------------------------------------

describe("Scrubber — disabled pointer guard (SC18)", () => {
  it("ignores pointerdown when disabled (no drag, no seek)", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} disabled={true} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 50, 120);

    expect(onSeek).not.toHaveBeenCalled();
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();
    const played = document.querySelector("[data-testid='played-bar']") as HTMLElement;
    expect(played.style.width).toBe("0%");
  });
});

// ---------------------------------------------------------------------------
// SC19 — Preview card must not freeze after a desktop drag-release.
//
// When setPointerCapture is released on pointerUp the browser dispatches a
// synthetic pointermove at the release coordinates. By then pointerDragRef is
// false, so it lands in the hover branch and would re-pin the preview card at
// the release spot — the card "freezes" there with zero real mouse movement.
//
// The fix suppresses hover re-seeding after a commit/cancel until the pointer
// moves to a DIFFERENT clientX or leaves the track (decision: "any new move
// along bar re-shows" — intentionally stricter than YouTube's glued tooltip).
//
// jsdom does NOT fire the synthetic move, so each test simulates it with an
// explicit pointerMove at the release clientX. rAF is stubbed synchronous so the
// hover state flushes inside act().
// ---------------------------------------------------------------------------

describe("Scrubber — preview card freeze after release (SC19)", () => {
  beforeEach(() => {
    // Synchronous rAF so the throttled hoverState update flushes within act().
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    vi.stubGlobal("cancelAnimationFrame", (_id: number) => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Track div (direct parent of played-bar) — owner of onPointerLeave. */
  function getTrack(): HTMLElement {
    return document.querySelector("[data-testid='played-bar']")!
      .parentElement as HTMLElement;
  }

  it("keeps the card hidden after release when the pointer holds still (freeze fixed)", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 90, 120);
    // Card is gone right after release (SC8).
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();

    // The synthetic release-move at the SAME clientX must not re-show the card.
    await act(async () => {
      fireEvent.pointerMove(slider, { clientX: 90, pointerId: 1 });
    });
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();
  });

  it("re-shows the card when the pointer moves to a new position on the bar", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 90, 120);

    // Synthetic no-move first (suppressed) ...
    await act(async () => {
      fireEvent.pointerMove(slider, { clientX: 90, pointerId: 1 });
    });
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();

    // ... then a real move to a DIFFERENT clientX re-shows the card there.
    await act(async () => {
      fireEvent.pointerMove(slider, { clientX: 40, pointerId: 1 });
    });
    const bubble = document.querySelector("[data-testid='scrub-bubble']");
    expect(bubble).not.toBeNull();
    // 40 / 120 → 40s → "0:40".
    expect(bubble!.textContent).toContain("0:40");
  });

  it("re-shows the card after leaving and re-entering the track at the release spot", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragTo(slider, 90, 120);

    // Leave the track — lifts suppression even without a position change.
    await act(async () => {
      fireEvent.pointerLeave(getTrack());
    });

    // Re-enter at the SAME clientX as the release: card returns (not suppressed).
    await act(async () => {
      fireEvent.pointerMove(slider, { clientX: 90, pointerId: 1 });
    });
    const bubble = document.querySelector("[data-testid='scrub-bubble']");
    expect(bubble).not.toBeNull();
    expect(bubble!.textContent).toContain("1:30");
  });
});

// ---------------------------------------------------------------------------
// SC20 — Chapter segmentation (visual overlay + preview-card title).
//
// When the `chapters` prop has ≥ 2 NormalizedChapter entries the Scrubber
// renders n-1 interior gap dividers as a pointer-events-none overlay on the
// continuous track rail. When absent / empty the rail is unchanged.
// The active chapter title is surfaced in the preview card (above the
// timestamp) during drags and hovers.
// ---------------------------------------------------------------------------

describe("Scrubber — chapter segmentation (SC20)", () => {
  // Shared 3-chapter fixture (n=3 → 2 interior boundaries → 2 gap dividers).
  const THREE_CHAPTERS: NormalizedChapter[] = [
    { start: 0,   end: 60,  title: "Intro"        },
    { start: 60,  end: 120, title: "Main Content"  },
    { start: 120, end: 180, title: "Outro"         },
  ];

  // Unstub globals injected inside individual tests (rAF stubs).
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // SC20-A — no chapters prop → no gap dividers; continuous rail unchanged.
  it("SC20-A: renders no chapter-segment-gap when chapters is omitted", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });
    expect(
      document.querySelectorAll("[data-testid='chapter-segment-gap']").length,
    ).toBe(0);
  });

  // SC20-B — empty chapters array → same result as no prop.
  it("SC20-B: renders no chapter-segment-gap when chapters=[]", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} chapters={[]} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });
    expect(
      document.querySelectorAll("[data-testid='chapter-segment-gap']").length,
    ).toBe(0);
  });

  // SC20-C — 3 chapters → exactly 2 interior gap dividers, all pointer-events-none.
  it("SC20-C: renders exactly n-1 gap dividers for n chapters, all pointer-events-none", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} chapters={THREE_CHAPTERS} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });
    const gaps = document.querySelectorAll("[data-testid='chapter-segment-gap']");
    expect(gaps.length).toBe(2); // n-1 = 3-1 = 2
    for (const gap of Array.from(gaps)) {
      expect((gap as HTMLElement).className).toContain("pointer-events-none");
    }
  });

  // SC20-D — gap dividers are positioned at the correct interior boundaries.
  it("SC20-D: gap dividers are left-positioned at chapters[1..n-1].start as percentages", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} chapters={THREE_CHAPTERS} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });
    const gaps = document.querySelectorAll("[data-testid='chapter-segment-gap']");
    expect(gaps.length).toBe(2);
    // chapters[1].start=60, duration=180 → (60/180)*100 ≈ 33.33%
    // chapters[2].start=120, duration=180 → (120/180)*100 ≈ 66.67%
    const leftValues = Array.from(gaps).map(
      (g) => (g as HTMLElement).style.left,
    );
    expect(leftValues[0]).toBe(`${(60 / 180) * 100}%`);
    expect(leftValues[1]).toBe(`${(120 / 180) * 100}%`);
  });

  // SC20-E — existing played/buffered/knob testids still present when segmented.
  it("SC20-E: existing played-bar, buffered-bar, scrub-knob all remain in the DOM with chapters", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} chapters={THREE_CHAPTERS} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });
    expect(document.querySelector("[data-testid='played-bar']")).not.toBeNull();
    expect(document.querySelector("[data-testid='buffered-bar']")).not.toBeNull();
    expect(document.querySelector("[data-testid='scrub-knob']")).not.toBeNull();
  });

  // SC20-F — chapter title absent before any drag/hover (no activePreview).
  it("SC20-F: scrub-chapter-title absent when there is no active drag or hover", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} chapters={THREE_CHAPTERS} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });
    expect(
      document.querySelector("[data-testid='scrub-chapter-title']"),
    ).toBeNull();
  });

  // SC20-G — drag surfaces scrub-chapter-title with the correct title.
  it("SC20-G: drag surfaces scrub-chapter-title with the correct chapter title for the previewed time", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} chapters={THREE_CHAPTERS} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    // Drag to 90s — rect mocked 1:1 so clientX=90 → time=90s (chapter 1 "Main Content").
    dragStart(slider, 90, 180);

    const title = document.querySelector("[data-testid='scrub-chapter-title']");
    expect(title).not.toBeNull();
    expect(title!.textContent).toContain("Main Content");
    // scrub-bubble is still present beneath the title.
    expect(
      document.querySelector("[data-testid='scrub-bubble']"),
    ).not.toBeNull();
  });

  // SC20-H — no scrub-chapter-title when chapters omitted, even during a drag.
  it("SC20-H: no scrub-chapter-title during drag when chapters is omitted", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 180);

    expect(
      document.querySelector("[data-testid='scrub-chapter-title']"),
    ).toBeNull();
    // But the timestamp bubble still shows normally.
    expect(
      document.querySelector("[data-testid='scrub-bubble']"),
    ).not.toBeNull();
  });

  // SC20-I — desktop hover surfaces the correct chapter title.
  it("SC20-I: hover surfaces scrub-chapter-title with the correct chapter title", async () => {
    // rAF synchronous so the throttled hoverState update flushes within act().
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    vi.stubGlobal("cancelAnimationFrame", (_id: number) => {});
    // Stub all element rects so clientX / 180 = pct → time = clientX (1-to-1 over duration=180).
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0, width: 180, top: 0, right: 180, bottom: 4, height: 4,
      x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);

    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} chapters={THREE_CHAPTERS} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // Hover via the track div (event bubbles to slider's onPointerMove).
    // clientX=150 → time=150s → chapter index 2 → "Outro".
    const track = document.querySelector("[data-testid='played-bar']")!
      .parentElement as HTMLElement;
    await act(async () => {
      fireEvent.pointerMove(track, { clientX: 150 });
    });

    const title = document.querySelector("[data-testid='scrub-chapter-title']");
    expect(title).not.toBeNull();
    expect(title!.textContent).toContain("Outro");
    // Timestamp bubble still present beside the chapter title.
    expect(
      document.querySelector("[data-testid='scrub-bubble']"),
    ).not.toBeNull();
  });

  // SC20-J — time + title share ONE row (same parent), timestamp first.
  it("SC20-J: timestamp and chapter title render on one line, time before title", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} chapters={THREE_CHAPTERS} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    dragStart(slider, 90, 180); // 90s → "Main Content"

    const bubble = document.querySelector("[data-testid='scrub-bubble']")!;
    const title = document.querySelector("[data-testid='scrub-chapter-title']")!;
    // Same line: identical parent row element.
    expect(bubble.parentElement).toBe(title.parentElement);
    // Time precedes the title in DOM order (time-first layout).
    expect(
      bubble.compareDocumentPosition(title) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  // SC20-K — the rail carries a CSS mask cutting transparent gaps at each
  // interior boundary (true gap, not a painted-over line). Asserted via the
  // CSS custom property the mask reads from (jsdom preserves custom props).
  it("SC20-K: segmented rail masks transparent gaps at interior boundaries", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(
      <Scrubber videoRef={ref} onSeek={vi.fn()} chapters={THREE_CHAPTERS} />,
    );
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });
    const rail = document.querySelector(
      "[data-testid='chapter-gap-rail']",
    ) as HTMLElement;
    expect(rail).not.toBeNull();
    const mask = rail.style.getPropertyValue("--chapter-gap-mask");
    expect(mask).toContain("transparent");
    // Cuts at chapters[1].start=60 (33.33%) and chapters[2].start=120 (66.67%).
    expect(mask).toContain(`${(60 / 180) * 100}%`);
    expect(mask).toContain(`${(120 / 180) * 100}%`);
  });

  // SC20-L — no gap mask when not segmented (continuous rail); the rail box
  // still renders (it holds the bar layers) but carries no mask custom prop.
  it("SC20-L: rail carries no gap mask when chapters are omitted", async () => {
    const ref = buildVideoRef({ duration: 180, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });
    const rail = document.querySelector(
      "[data-testid='chapter-gap-rail']",
    ) as HTMLElement;
    expect(rail).not.toBeNull();
    expect(rail.style.getPropertyValue("--chapter-gap-mask")).toBe("");
  });
});
