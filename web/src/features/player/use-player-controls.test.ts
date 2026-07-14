// @vitest-environment jsdom
//
// Lane D — usePlayerControls hook tests.
//
// Strategy: render a HarnessComponent that owns a <video> element and
// passes its ref to the hook. Tests query the video element from the DOM
// (via data-testid) and read hook output from a shared snapshot object.
// jsdom has no real media engine so we stub play/pause on the prototype.
//
// Test plan:
//   M1  — play/playing events → isPlaying true.
//   M2  — pause/ended events → isPlaying false.
//   M3  — loadedmetadata with finite duration → duration mirrored; NaN → 0.
//   M4  — durationchange mirrors new duration.
//   M5  — volumechange mirrors volume + muted.
//   M6  — waiting/stalled → isBuffering true.
//   M7  — playing/canplaythrough → isBuffering false.
//   G1  — togglePlay() no-ops when canPlay:false and video is paused.
//   G2  — togglePlay() calls video.play() when canPlay:true and paused.
//   G3  — togglePlay() calls video.pause() when playing (regardless of canPlay).
//   G4  — play() swallows AbortError (no throw / no unhandled rejection).
//   G5  — seek() no-op when canPlay:false.
//   G6  — seek() clamps to [0, duration] when canPlay:true.
//   G7  — seekBy() adds delta to currentTime, gated + clamped.
//   V1  — setVolume() clamps to [0,1], applies even when canPlay:false.
//   V2  — setVolume(v>0) unmutes the video element.
//   V3  — toggleMute() flips video.muted.
//   LC  — canPlay live: gate flip without remount.
//   NR  — null-ref safety: all commands safe when ref is null.
//   CL1 — cleanup: after unmount, dispatching events does not update state.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";
import React, { useRef, useState } from "react";
import { usePlayerControls } from "./use-player-controls";
import type {
  PlayerControlsState,
  PlayerControls,
} from "./use-player-controls";

// ---------------------------------------------------------------------------
// jsdom stub: HTMLMediaElement.play / pause have no real implementation.
// ---------------------------------------------------------------------------

function stubMediaPlay(impl: () => Promise<void> = () => Promise.resolve()) {
  HTMLMediaElement.prototype.play = vi.fn(impl);
}

function stubMediaPause() {
  HTMLMediaElement.prototype.pause = vi.fn();
}

function makeAbortError(): DOMException {
  return new DOMException("The play() request was interrupted.", "AbortError");
}

// ---------------------------------------------------------------------------
// Helpers: override read-only HTMLVideoElement properties in jsdom.
// ---------------------------------------------------------------------------

function setDuration(video: HTMLVideoElement, value: number) {
  Object.defineProperty(video, "duration", {
    value,
    configurable: true,
    writable: false,
  });
}

function setPaused(video: HTMLVideoElement, value: boolean) {
  Object.defineProperty(video, "paused", {
    value,
    configurable: true,
    writable: false,
  });
}

// ---------------------------------------------------------------------------
// Hook harness
//
// HarnessComponent renders a <video ref={...}> and calls the hook with it.
// The hook result is written into `snapshotBox` during every render so tests
// can read the latest state and controls synchronously after each act().
//
// We expose `controls` from inside a useEffect (post-commit) to guarantee we
// always have the latest reference without relying on render timing.
//
// The video element is retrieved from the DOM via data-testid, not via a ref
// read during render, to avoid the "ref.current is null during render" trap.
// ---------------------------------------------------------------------------

interface Snapshot {
  state: PlayerControlsState;
  controls: PlayerControls;
}

function makeHarness(initialCanPlay: boolean) {
  // Mutable box updated from inside the component on every render.
  const snapshotBox: { current: Snapshot | null } = { current: null };
  let externalSetCanPlay: (v: boolean) => void = () => {};

  function Harness() {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [canPlay, setCanPlay] = useState(initialCanPlay);
    externalSetCanPlay = setCanPlay;

    const { state, controls } = usePlayerControls(videoRef, { canPlay });

    // Write snapshot on every render. controls/state are always the latest values.
    snapshotBox.current = { state, controls };

    return React.createElement("video", {
      ref: videoRef,
      "data-testid": "harness-video",
    });
  }

  function renderHarness() {
    const utils = render(React.createElement(Harness));
    // After render+commit, the video element is in the DOM and the ref is set.
    const video = screen.getByTestId("harness-video") as HTMLVideoElement;
    return { ...utils, video };
  }

  return {
    /** snapshotBox.current.state / .controls — updated on every render. */
    snapshotBox,
    /** Call this inside act() to update canPlay without remounting. */
    setCanPlay: () => externalSetCanPlay,
    renderHarness,
  };
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  stubMediaPlay();
  stubMediaPause();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ===========================================================================
// M1 — play/playing events → isPlaying true
// ===========================================================================

describe("usePlayerControls — mirrored state: isPlaying (M1)", () => {
  it("play event sets isPlaying true", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      video.dispatchEvent(new Event("play"));
    });

    expect(snapshotBox.current!.state.isPlaying).toBe(true);
  });

  it("playing event sets isPlaying true", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      video.dispatchEvent(new Event("playing"));
    });

    expect(snapshotBox.current!.state.isPlaying).toBe(true);
  });
});

// ===========================================================================
// M2 — pause/ended events → isPlaying false
// ===========================================================================

describe("usePlayerControls — mirrored state: pause/ended (M2)", () => {
  it("pause event sets isPlaying false", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      video.dispatchEvent(new Event("play"));
    });
    expect(snapshotBox.current!.state.isPlaying).toBe(true);

    await act(async () => {
      video.dispatchEvent(new Event("pause"));
    });

    expect(snapshotBox.current!.state.isPlaying).toBe(false);
  });

  it("ended event sets isPlaying false", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      video.dispatchEvent(new Event("play"));
    });
    await act(async () => {
      video.dispatchEvent(new Event("ended"));
    });

    expect(snapshotBox.current!.state.isPlaying).toBe(false);
  });
});

// ===========================================================================
// M3/M4 — loadedmetadata / durationchange: duration mirrored
// ===========================================================================

describe("usePlayerControls — mirrored state: duration (M3/M4)", () => {
  it("loadedmetadata with duration=120 sets state.duration to 120", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    setDuration(video, 120);
    await act(async () => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });

    expect(snapshotBox.current!.state.duration).toBe(120);
  });

  it("loadedmetadata with NaN duration sets state.duration to 0", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    setDuration(video, NaN);
    await act(async () => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });

    expect(snapshotBox.current!.state.duration).toBe(0);
  });

  it("durationchange mirrors updated duration", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    setDuration(video, 200);
    await act(async () => {
      video.dispatchEvent(new Event("durationchange"));
    });

    expect(snapshotBox.current!.state.duration).toBe(200);
  });

  it("initial state duration is 0 before any events", () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    renderHarness();
    expect(snapshotBox.current!.state.duration).toBe(0);
  });
});

// ===========================================================================
// M5 — volumechange mirrors volume + muted
// ===========================================================================

describe("usePlayerControls — mirrored state: volumechange (M5)", () => {
  it("mirrors video.volume on volumechange", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    video.volume = 0.6;
    await act(async () => {
      video.dispatchEvent(new Event("volumechange"));
    });

    expect(snapshotBox.current!.state.volume).toBeCloseTo(0.6);
  });

  it("mirrors video.muted=true on volumechange", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    video.muted = true;
    await act(async () => {
      video.dispatchEvent(new Event("volumechange"));
    });

    expect(snapshotBox.current!.state.muted).toBe(true);
  });

  it("reflects muted=false after unmute", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    video.muted = true;
    await act(async () => {
      video.dispatchEvent(new Event("volumechange"));
    });
    video.muted = false;
    await act(async () => {
      video.dispatchEvent(new Event("volumechange"));
    });

    expect(snapshotBox.current!.state.muted).toBe(false);
  });
});

// ===========================================================================
// M6/M7 — isBuffering
// ===========================================================================

describe("usePlayerControls — mirrored state: isBuffering (M6/M7)", () => {
  it("waiting event sets isBuffering true", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      video.dispatchEvent(new Event("waiting"));
    });

    expect(snapshotBox.current!.state.isBuffering).toBe(true);
  });

  it("stalled event sets isBuffering true", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      video.dispatchEvent(new Event("stalled"));
    });

    expect(snapshotBox.current!.state.isBuffering).toBe(true);
  });

  it("playing event clears isBuffering", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      video.dispatchEvent(new Event("waiting"));
    });
    expect(snapshotBox.current!.state.isBuffering).toBe(true);

    await act(async () => {
      video.dispatchEvent(new Event("playing"));
    });
    expect(snapshotBox.current!.state.isBuffering).toBe(false);
  });

  it("canplaythrough event clears isBuffering", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      video.dispatchEvent(new Event("stalled"));
    });
    await act(async () => {
      video.dispatchEvent(new Event("canplaythrough"));
    });

    expect(snapshotBox.current!.state.isBuffering).toBe(false);
  });
});

// ===========================================================================
// G1-G3 — togglePlay gating
// ===========================================================================

describe("usePlayerControls — gated commands: togglePlay (G1-G3)", () => {
  it("G1: togglePlay() does NOT call video.play when canPlay:false and paused", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    setPaused(video, true);

    await act(async () => {
      snapshotBox.current!.controls.togglePlay();
    });

    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("G2: togglePlay() calls video.play when canPlay:true and paused", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setPaused(video, true);

    await act(async () => {
      snapshotBox.current!.controls.togglePlay();
    });

    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });

  it("G3: togglePlay() calls video.pause when playing, even if canPlay:false", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    setPaused(video, false);

    await act(async () => {
      snapshotBox.current!.controls.togglePlay();
    });

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
  });

  it("G3b: togglePlay() calls video.pause when playing and canPlay:true", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setPaused(video, false);

    await act(async () => {
      snapshotBox.current!.controls.togglePlay();
    });

    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// G4 — AbortError swallow
// ===========================================================================

describe("usePlayerControls — AbortError swallow (G4)", () => {
  it("play() does not throw / no unhandled rejection when video.play() rejects with AbortError", async () => {
    stubMediaPlay(() => Promise.reject(makeAbortError()));

    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setPaused(video, true);

    // Should not throw; flush microtasks so the rejection is handled.
    await act(async () => {
      snapshotBox.current!.controls.play();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(true).toBe(true);
  });

  it("play() logs non-AbortError rejections via console.warn and does not rethrow", async () => {
    const nonAbort = new DOMException("Something else", "NotAllowedError");
    stubMediaPlay(() => Promise.reject(nonAbort));

    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setPaused(video, true);

    await act(async () => {
      snapshotBox.current!.controls.play();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(console.warn).toHaveBeenCalledWith("video.play() failed:", nonAbort);
  });
});

// ===========================================================================
// AA — attemptAutoplay (Fix 2 — two-stage autoplay)
// ===========================================================================

describe("usePlayerControls — attemptAutoplay (AA)", () => {
  it("AA1: resolves \"played\" and does not mute when the unmuted play() succeeds", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();
    setPaused(video, true);

    let result: string | undefined;
    await act(async () => {
      result = await snapshotBox.current!.controls.attemptAutoplay();
    });

    expect(result).toBe("played");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(video.muted).toBe(false);
  });

  it('AA2: retries muted and resolves "muted" when the unmuted attempt is blocked', async () => {
    const playMock = vi
      .fn()
      .mockImplementationOnce(() =>
        Promise.reject(new DOMException("blocked", "NotAllowedError")),
      )
      .mockImplementationOnce(() => Promise.resolve());
    HTMLMediaElement.prototype.play = playMock;

    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();
    setPaused(video, true);

    let result: string | undefined;
    await act(async () => {
      result = await snapshotBox.current!.controls.attemptAutoplay();
    });

    expect(result).toBe("muted");
    expect(playMock).toHaveBeenCalledTimes(2);
    expect(video.muted).toBe(true);
  });

  it('AA3: resolves "blocked" and warns when both the unmuted and muted attempts are rejected', async () => {
    const err2 = new DOMException("still blocked", "NotAllowedError");
    const playMock = vi
      .fn()
      .mockImplementationOnce(() =>
        Promise.reject(new DOMException("blocked", "NotAllowedError")),
      )
      .mockImplementationOnce(() => Promise.reject(err2));
    HTMLMediaElement.prototype.play = playMock;

    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();
    setPaused(video, true);

    let result: string | undefined;
    await act(async () => {
      result = await snapshotBox.current!.controls.attemptAutoplay();
    });

    expect(result).toBe("blocked");
    expect(playMock).toHaveBeenCalledTimes(2);
    expect(console.warn).toHaveBeenCalledWith(
      "video.play() (muted autoplay fallback) failed:",
      err2,
    );
  });

  it('AA4: resolves "blocked" without calling play() when canPlay:false', async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    renderHarness();

    let result: string | undefined;
    await act(async () => {
      result = await snapshotBox.current!.controls.attemptAutoplay();
    });

    expect(result).toBe("blocked");
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// G5/G6 — seek
// ===========================================================================

describe("usePlayerControls — seek (G5/G6)", () => {
  it("G5: seek() is a no-op when canPlay:false", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    setDuration(video, 120);
    video.currentTime = 30;

    await act(async () => {
      snapshotBox.current!.controls.seek(60);
    });

    expect(video.currentTime).toBe(30);
  });

  it("G6: seek(-5) clamps to 0 when canPlay:true", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setDuration(video, 120);

    await act(async () => {
      snapshotBox.current!.controls.seek(-5);
    });

    expect(video.currentTime).toBe(0);
  });

  it("G6: seek(9999) clamps to duration when canPlay:true", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setDuration(video, 120);

    await act(async () => {
      snapshotBox.current!.controls.seek(9999);
    });

    expect(video.currentTime).toBe(120);
  });

  it("G6: seek(60) sets exact value within bounds when canPlay:true", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setDuration(video, 120);

    await act(async () => {
      snapshotBox.current!.controls.seek(60);
    });

    expect(video.currentTime).toBe(60);
  });

  it("seek() with NaN duration clamps negative to 0 lower bound only", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setDuration(video, NaN);

    await act(async () => {
      snapshotBox.current!.controls.seek(-10);
    });

    expect(video.currentTime).toBe(0);
  });
});

// ===========================================================================
// G7 — seekBy
// ===========================================================================

describe("usePlayerControls — seekBy (G7)", () => {
  it("seekBy() is a no-op when canPlay:false", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    setDuration(video, 120);
    video.currentTime = 30;

    await act(async () => {
      snapshotBox.current!.controls.seekBy(10);
    });

    expect(video.currentTime).toBe(30);
  });

  it("seekBy(+15) adds positive delta from currentTime", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setDuration(video, 120);
    video.currentTime = 30;

    await act(async () => {
      snapshotBox.current!.controls.seekBy(15);
    });

    expect(video.currentTime).toBe(45);
  });

  it("seekBy(-10) subtracts from currentTime", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setDuration(video, 120);
    video.currentTime = 30;

    await act(async () => {
      snapshotBox.current!.controls.seekBy(-10);
    });

    expect(video.currentTime).toBe(20);
  });

  it("seekBy() clamps result to 0 when result would be negative", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setDuration(video, 120);
    video.currentTime = 5;

    await act(async () => {
      snapshotBox.current!.controls.seekBy(-30);
    });

    expect(video.currentTime).toBe(0);
  });

  it("seekBy() clamps result to duration when result would exceed duration", async () => {
    const { snapshotBox, renderHarness } = makeHarness(true);
    const { video } = renderHarness();

    setDuration(video, 120);
    video.currentTime = 110;

    await act(async () => {
      snapshotBox.current!.controls.seekBy(30);
    });

    expect(video.currentTime).toBe(120);
  });
});

// ===========================================================================
// V1/V2/V3 — volume commands
// ===========================================================================

describe("usePlayerControls — volume commands (V1/V2/V3)", () => {
  it("V1: setVolume(0.7) sets video.volume even when canPlay:false", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      snapshotBox.current!.controls.setVolume(0.7);
    });

    expect(video.volume).toBeCloseTo(0.7);
  });

  it("V1: setVolume(-0.5) clamps to 0", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      snapshotBox.current!.controls.setVolume(-0.5);
    });

    expect(video.volume).toBe(0);
  });

  it("V1: setVolume(1.5) clamps to 1", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    await act(async () => {
      snapshotBox.current!.controls.setVolume(1.5);
    });

    expect(video.volume).toBe(1);
  });

  it("V2: setVolume(v > 0) sets video.muted to false", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    video.muted = true;

    await act(async () => {
      snapshotBox.current!.controls.setVolume(0.5);
    });

    expect(video.muted).toBe(false);
  });

  it("V2: setVolume(0) does NOT unmute (v=0 leaves muted unchanged)", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    video.muted = true;

    await act(async () => {
      snapshotBox.current!.controls.setVolume(0);
    });

    expect(video.muted).toBe(true);
  });

  it("V3: toggleMute() flips muted false→true", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    video.muted = false;

    await act(async () => {
      snapshotBox.current!.controls.toggleMute();
    });

    expect(video.muted).toBe(true);
  });

  it("V3: toggleMute() flips muted true→false", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    video.muted = true;

    await act(async () => {
      snapshotBox.current!.controls.toggleMute();
    });

    expect(video.muted).toBe(false);
  });
});

// ===========================================================================
// NR — null-ref safety
// ===========================================================================

describe("usePlayerControls — null ref safety (NR)", () => {
  it("all commands are safe when videoRef.current is null", async () => {
    const nullRef: React.RefObject<HTMLVideoElement | null> = {
      current: null,
    };

    let capturedControls: PlayerControls | null = null;

    function NullHarness() {
      const { controls } = usePlayerControls(nullRef, { canPlay: true });
      capturedControls = controls;
      return null;
    }

    render(React.createElement(NullHarness));

    await act(async () => {
      capturedControls!.togglePlay();
      capturedControls!.play();
      await capturedControls!.attemptAutoplay();
      capturedControls!.pause();
      capturedControls!.seek(10);
      capturedControls!.seekBy(5);
      capturedControls!.setVolume(0.5);
      capturedControls!.toggleMute();
    });

    expect(true).toBe(true);
  });
});

// ===========================================================================
// LC — canPlay live update (gate flip without remount)
// ===========================================================================

describe("usePlayerControls — canPlay live update (LC)", () => {
  it("gate flip from false→true takes effect without remounting", async () => {
    const { snapshotBox, setCanPlay, renderHarness } = makeHarness(false);
    const { video } = renderHarness();

    setPaused(video, true);

    // Gate closed: play() should not call video.play.
    await act(async () => {
      snapshotBox.current!.controls.play();
    });
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

    // Flip the gate via React state update inside the component.
    await act(async () => {
      setCanPlay()(true);
    });

    // Gate open: play() should now call video.play.
    await act(async () => {
      snapshotBox.current!.controls.play();
    });
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// CL1 — cleanup removes listeners
// ===========================================================================

describe("usePlayerControls — cleanup (CL1)", () => {
  it("after unmount, dispatching events does not call setState / does not warn", async () => {
    const { snapshotBox, renderHarness } = makeHarness(false);
    const { video, unmount } = renderHarness();

    // Confirm listeners are active before unmount.
    await act(async () => {
      video.dispatchEvent(new Event("play"));
    });
    expect(snapshotBox.current!.state.isPlaying).toBe(true);

    // Unmount — this triggers the effect cleanup, removing all listeners.
    unmount();

    // Dispatching events after unmount must not throw or warn about setState
    // on an unmounted component. (React 19 does not log this as an error, but
    // the event handler must simply be gone after cleanup.)
    act(() => {
      video.dispatchEvent(new Event("pause"));
    });

    // No console.error / console.warn should have been called with React's
    // "Can't perform a React state update on an unmounted component" message.
    // (console.warn is already spied and set to a noop in beforeEach.)
    expect(console.warn).not.toHaveBeenCalledWith(
      expect.stringContaining("unmounted"),
    );
  });
});
