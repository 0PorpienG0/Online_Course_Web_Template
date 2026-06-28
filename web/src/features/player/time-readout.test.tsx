// @vitest-environment jsdom
//
// Lane D — TimeReadout component tests.
//
// TimeReadout is the inline "currentTime / duration" display in the control-bar
// button row. Like the Scrubber (D6) it subscribes directly to the video
// element and keeps its own local state, so the 4×/sec timeupdate re-renders
// stay scoped to this leaf instead of the whole control bar.
//
// Test plan:
//   TR1 — Shows "0:00 / 0:00" before any metadata.
//   TR2 — timeupdate + loadedmetadata update the readout.
//   TR3 — durationchange updates the readout.
//   TR4 — Formats hours as "h:mm:ss".
//   TR5 — Cleans up event listeners on unmount.
//   TR6 — `seeking` updates the readout immediately (before timeupdate).
//   TR7 — `seeked` mirrors the element's landed position.
//   TR8 — `previewTime` overrides the left value while a scrub is in progress.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import React from "react";
import { TimeReadout } from "./time-readout";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a fake videoRef with stubbed duration / currentTime. */
function buildVideoRef(opts: {
  duration?: number;
  currentTime?: number;
}): React.RefObject<HTMLVideoElement | null> {
  const video = document.createElement("video");

  Object.defineProperty(video, "duration", {
    configurable: true,
    get: () => opts.duration ?? NaN,
  });

  Object.defineProperty(video, "currentTime", {
    configurable: true,
    writable: true,
    value: opts.currentTime ?? 0,
  });

  return { current: video };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// TR1 — Default "0:00 / 0:00" before metadata.
// ---------------------------------------------------------------------------

describe("TimeReadout — default (TR1)", () => {
  it("shows '0:00 / 0:00' when video has no metadata yet", () => {
    const ref = buildVideoRef({});
    render(<TimeReadout videoRef={ref} />);
    expect(screen.getByText(/0:00\s*\/\s*0:00/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// TR2 — timeupdate / loadedmetadata update the readout.
// ---------------------------------------------------------------------------

describe("TimeReadout — event-driven updates (TR2)", () => {
  it("shows formatted time after timeupdate + loadedmetadata", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    render(<TimeReadout videoRef={ref} />);

    (ref.current as HTMLVideoElement & { currentTime: number }).currentTime = 30;
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    // 30 / 120 → "0:30 / 2:00"
    expect(screen.getByText(/0:30\s*\/\s*2:00/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// TR3 — durationchange updates the readout.
// ---------------------------------------------------------------------------

describe("TimeReadout — durationchange (TR3)", () => {
  it("updates the readout after durationchange", async () => {
    const ref = buildVideoRef({ duration: 0, currentTime: 0 });
    render(<TimeReadout videoRef={ref} />);

    Object.defineProperty(ref.current, "duration", {
      configurable: true,
      get: () => 65,
    });
    await act(async () => {
      ref.current!.dispatchEvent(new Event("durationchange"));
    });

    expect(screen.getByText(/0:00\s*\/\s*1:05/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// TR4 — Hour-long durations format as "h:mm:ss".
// ---------------------------------------------------------------------------

describe("TimeReadout — hour formatting (TR4)", () => {
  it("formats hours with a slash separator", async () => {
    const ref = buildVideoRef({ duration: 3661, currentTime: 5 });
    render(<TimeReadout videoRef={ref} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    // "0:05 / 1:01:01"
    expect(screen.getByText(/0:05\s*\/\s*1:01:01/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// TR5 — Cleanup: event listeners removed on unmount.
// ---------------------------------------------------------------------------

describe("TimeReadout — cleanup (TR5)", () => {
  it("removes event listeners on unmount (no stale-closure errors)", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 10 });
    const { unmount } = render(<TimeReadout videoRef={ref} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    expect(() => unmount()).not.toThrow();
    expect(() => {
      ref.current!.dispatchEvent(new Event("timeupdate"));
    }).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// TR6 — `seeking` updates the readout immediately (Feature 1).
//
// The browser defers `timeupdate` on a seek into unbuffered video until the
// seek resolves, so the displayed time would lag the user's action. Subscribing
// to `seeking` (which carries the clamped target the instant a seek is assigned)
// makes the readout jump immediately. No `timeupdate` is dispatched here — the
// only thing that can move the readout is the `seeking` subscription.
// ---------------------------------------------------------------------------

describe("TimeReadout — immediate time-on-seek (TR6)", () => {
  it("updates the readout on `seeking` before any timeupdate", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    render(<TimeReadout videoRef={ref} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // Assign a seek target and fire ONLY `seeking` (no timeupdate).
    (ref.current as HTMLVideoElement & { currentTime: number }).currentTime = 84;
    await act(async () => {
      ref.current!.dispatchEvent(new Event("seeking"));
    });

    // 84 / 120 → "1:24 / 2:00"
    expect(screen.getByText(/1:24\s*\/\s*2:00/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// TR7 — `seeked` mirrors the element's authoritative landed position.
//
// After a seek resolves the element may land slightly off the requested target
// (keyframe snap). `seeked` reads video.currentTime so the readout reflects the
// real landed position.
// ---------------------------------------------------------------------------

describe("TimeReadout — seeked correction (TR7)", () => {
  it("mirrors the landed position on `seeked`", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    render(<TimeReadout videoRef={ref} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    (ref.current as HTMLVideoElement & { currentTime: number }).currentTime = 90;
    await act(async () => {
      ref.current!.dispatchEvent(new Event("seeked"));
    });

    // 90 / 120 → "1:30 / 2:00"
    expect(screen.getByText(/1:30\s*\/\s*2:00/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// TR8 — `previewTime` overrides the left value (readout follows the drag).
//
// During a scrub the floating bubble shows the drag target while the bar's
// LEFT value shows the stale playback position — two numbers that disagree and
// read as a bug. ControlBar lifts the drag value out of the Scrubber and feeds
// it back as `previewTime`; when non-null it overrides the left value. The
// `/ duration` side stays video-driven. Null/omitted → today's behaviour.
// ---------------------------------------------------------------------------

describe("TimeReadout — drag preview override (TR8)", () => {
  it("overrides the left value with previewTime; duration stays video-driven", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    render(<TimeReadout videoRef={ref} previewTime={45} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // 45 / 120 → "0:45 / 2:00" — left is the preview, right is the real duration.
    expect(screen.getByText(/0:45\s*\/\s*2:00/)).toBeInTheDocument();
  });

  it("falls back to currentTime when previewTime is null or omitted", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 30 });
    const { rerender } = render(<TimeReadout videoRef={ref} previewTime={null} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    // null → video-driven: 30 / 120 → "0:30 / 2:00".
    expect(screen.getByText(/0:30\s*\/\s*2:00/)).toBeInTheDocument();

    // Omitting the prop entirely behaves identically (today's default).
    rerender(<TimeReadout videoRef={ref} />);
    expect(screen.getByText(/0:30\s*\/\s*2:00/)).toBeInTheDocument();
  });

  it("previewTime wins over a stale currentTime mid-drag", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    render(<TimeReadout videoRef={ref} previewTime={84} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // A 4 Hz tick advances the element's currentTime, but the preview must win.
    (ref.current as HTMLVideoElement & { currentTime: number }).currentTime = 10;
    await act(async () => {
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    // 84 / 120 → "1:24 / 2:00" (preview), NOT 0:10.
    expect(screen.getByText(/1:24\s*\/\s*2:00/)).toBeInTheDocument();
  });

  it("treats previewTime=0 as a real override (not a fallback)", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 30 });
    render(<TimeReadout videoRef={ref} previewTime={0} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    // previewTime=0 must show 0:00 on the left, not fall through to currentTime=30.
    expect(screen.getByText(/0:00\s*\/\s*2:00/)).toBeInTheDocument();
  });
});
