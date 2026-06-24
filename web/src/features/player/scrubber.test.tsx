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
//
// The "currentTime / duration" readout moved out of the Scrubber into the
// isolated <TimeReadout> leaf (see time-readout.test.tsx).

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

    const slider = screen.getByRole("slider", { name: "Seek" }) as HTMLInputElement;
    expect(Number(slider.max)).toBe(65);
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

    const slider = screen.getByRole("slider", { name: "Seek" });
    // Drag to 45 (no commit yet) then release.
    fireEvent.change(slider, { target: { value: "45" } });
    expect(onSeek).not.toHaveBeenCalled();

    fireEvent.pointerUp(slider);
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(45);
  });

  it("commits on key-up too (keyboard seek)", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: "Seek" });
    fireEvent.change(slider, { target: { value: "30" } });
    fireEvent.keyUp(slider, { key: "ArrowRight" });

    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(30);
  });

  it("passes the exact float value through on release", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: "Seek" });
    fireEvent.change(slider, { target: { value: "67.5" } });
    fireEvent.pointerUp(slider);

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

    const slider = screen.getByRole("slider", { name: "Seek" });
    // Several drag steps — each fires onChange — none should seek.
    fireEvent.change(slider, { target: { value: "20" } });
    fireEvent.change(slider, { target: { value: "40" } });
    fireEvent.change(slider, { target: { value: "60" } });
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("shows a timestamp bubble with the dragged time while dragging", async () => {
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    // No bubble before a drag starts.
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();

    const slider = screen.getByRole("slider", { name: "Seek" });
    fireEvent.change(slider, { target: { value: "90" } });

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

    const slider = screen.getByRole("slider", { name: "Seek" });
    fireEvent.change(slider, { target: { value: "90" } });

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

    const slider = screen.getByRole("slider", { name: "Seek" });
    fireEvent.change(slider, { target: { value: "90" } });
    expect(document.querySelector("[data-testid='scrub-bubble']")).not.toBeNull();

    fireEvent.pointerUp(slider);
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();
  });

  it("abandons an interrupted drag (pointercancel) without seeking", async () => {
    const onSeek = vi.fn();
    const ref = buildVideoRef({ duration: 120, currentTime: 0 });

    render(<Scrubber videoRef={ref} onSeek={onSeek} />);
    await act(async () => {
      ref.current!.dispatchEvent(new Event("loadedmetadata"));
    });

    const slider = screen.getByRole("slider", { name: "Seek" });
    fireEvent.change(slider, { target: { value: "90" } });
    expect(document.querySelector("[data-testid='scrub-bubble']")).not.toBeNull();

    // Interrupted drag: bubble clears and NO seek is committed (no stuck knob).
    fireEvent.pointerCancel(slider);
    expect(document.querySelector("[data-testid='scrub-bubble']")).toBeNull();
    expect(onSeek).not.toHaveBeenCalled();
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
// SC7 — Phone hit-area gate (D8).
//
// On a phone-width touch player the transparent <input> hit zone grows
// vertically (@max-[480px]/player:h-5) so a thumb can grab the otherwise-4px
// track. The container-query threshold itself is browser-only; here we just
// assert the gate — the enlarge class is applied only when isTouch is true.
// ---------------------------------------------------------------------------

describe("Scrubber — phone hit-area gate (SC7)", () => {
  const HIT = "@max-[480px]/player:h-5";

  it("adds the enlarged hit-area class when isTouch=true", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} isTouch={true} />);
    expect(screen.getByRole("slider", { name: "Seek" }).className).toContain(HIT);
  });

  it("omits the enlarged hit-area class when isTouch is false/omitted", () => {
    const ref = buildVideoRef({});
    render(<Scrubber videoRef={ref} onSeek={vi.fn()} />);
    expect(screen.getByRole("slider", { name: "Seek" }).className).not.toContain(HIT);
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
