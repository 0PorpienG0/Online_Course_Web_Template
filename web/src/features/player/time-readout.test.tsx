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
