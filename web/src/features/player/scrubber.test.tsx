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
//   SC2 — timeupdate + loadedmetadata events update the range value and time readout.
//   SC3 — Buffered shading width reflects mocked buffered ranges.
//   SC4 — Changing the range input fires onSeek with the numeric value.
//   SC5 — disabled prop disables the range input.
//   SC6 — Shows the formatTime readout "currentTime / duration".
//   SC7 — Cleans up event listeners on unmount.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import React from "react";
import { Scrubber } from "./scrubber";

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
}): React.RefObject<HTMLVideoElement | null> {
  const video = document.createElement("video");

  Object.defineProperty(video, "duration", {
    configurable: true,
    get: () => opts.duration ?? NaN,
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
    expect(screen.getByRole("slider", { name: "Seek" })).toBeInTheDocument();
  });

  it("shows '0:00 / 0:00' when video has no metadata yet", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    // Should display "0:00 / 0:00" (no metadata yet)
    expect(screen.getByText(/0:00\s*\/\s*0:00/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// SC2 — timeupdate / loadedmetadata events update range and readout.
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

    const slider = screen.getByRole("slider", { name: "Seek" }) as HTMLInputElement;
    expect(Number(slider.value)).toBe(30);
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

    const slider = screen.getByRole("slider", { name: "Seek" }) as HTMLInputElement;
    expect(Number(slider.max)).toBe(120);
  });

  it("shows formatted time readout after timeupdate", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);

    (ref.current as HTMLVideoElement & { currentTime: number }).currentTime = 30;
    await act(async () => {
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // 30 / 120 → "0:30 / 2:00"
    expect(screen.getByText(/0:30\s*\/\s*2:00/)).toBeInTheDocument();
  });

  it("updates readout after durationchange", async () => {
    const ref = buildVideoRef({ duration: 0, currentTime: 0 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);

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
// SC4 — Changing the range fires onSeek with numeric value.
// ---------------------------------------------------------------------------

describe("Scrubber — onSeek callback (SC4)", () => {
  it("calls onSeek with the numeric value when range changes", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: "Seek" });
    fireEvent.change(slider, { target: { value: "45" } });

    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(45);
  });

  it("passes the exact float value when range has a fractional target", () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);

    const slider = screen.getByRole("slider", { name: "Seek" });
    fireEvent.change(slider, { target: { value: "67.5" } });

    expect(onSeek).toHaveBeenCalledWith(67.5);
  });
});

// ---------------------------------------------------------------------------
// SC5 — disabled prop disables the range input.
// ---------------------------------------------------------------------------

describe("Scrubber — disabled state (SC5)", () => {
  it("disables the range input when disabled=true", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} disabled={true} />);
    const slider = screen.getByRole("slider", { name: "Seek" });
    expect(slider).toBeDisabled();
  });

  it("does not disable the range input when disabled is omitted", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    const slider = screen.getByRole("slider", { name: "Seek" });
    expect(slider).not.toBeDisabled();
  });

  it("does not disable the range input when disabled=false", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} disabled={false} />);
    const slider = screen.getByRole("slider", { name: "Seek" });
    expect(slider).not.toBeDisabled();
  });
});

// ---------------------------------------------------------------------------
// SC6 — Time readout "currentTime / duration" lives in the Scrubber.
// ---------------------------------------------------------------------------

describe("Scrubber — time readout (SC6)", () => {
  it("shows formatted time text with a slash separator", async () => {
    const ref = buildVideoRef({ duration: 3661, currentTime: 5 });
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);

    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
      ref.current!.dispatchEvent(new Event("timeupdate"));
    });

    // "0:05 / 1:01:01"
    expect(screen.getByText(/0:05\s*\/\s*1:01:01/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// SC7 — Cleanup: event listeners removed on unmount.
// ---------------------------------------------------------------------------

describe("Scrubber — cleanup (SC7)", () => {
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
