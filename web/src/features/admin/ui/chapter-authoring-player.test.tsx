// @vitest-environment jsdom
//
// T5 — chapter-authoring player tests.
//
// Proves the three load-bearing behaviors of the lean authoring player:
//   1. EXACTLY ONE re-mint fires at the token-refresh boundary (no re-mint just
//      before it; exactly one additional mint the moment it is crossed).
//   2. ZERO heartbeat and ZERO lease calls — the ONLY endpoint ever hit is the
//      admin mint URL. (The student watch player POSTs the heartbeat/lease; this
//      admin authoring player deliberately does not.)
//   3. Capture reads the live playhead and floors it to whole seconds before
//      surfacing it via onCapture.
//
// Mocking mirrors course-player.test.tsx: hls.js and the token-loader factory
// are mocked so no real HLS runs; fetch is a vi.fn returning a known mint body.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import React from "react";

// --- hls.js: mocked so bootstrap's dynamic import resolves to a fake ---------
const mockHlsLoadSource = vi.fn();
const mockHlsAttachMedia = vi.fn();
const mockHlsDestroy = vi.fn();
const mockHlsIsSupported = vi.fn(() => true);

const mockHlsInstance = {
  loadSource: mockHlsLoadSource,
  attachMedia: mockHlsAttachMedia,
  destroy: mockHlsDestroy,
};

vi.mock("hls.js", () => {
  function MockHls(config?: unknown) {
    void config;
    return mockHlsInstance;
  }
  MockHls.isSupported = mockHlsIsSupported;
  return { default: MockHls };
});

// --- token-loader factory: return a trivial loader so no real hls.js loads ---
vi.mock("@/features/video-protect/hls-loader", () => ({
  createTokenLoaderConfig: vi.fn(() =>
    Promise.resolve({ loader: class FakeLoader {} }),
  ),
}));

import { ChapterAuthoringPlayer } from "./chapter-authoring-player";

// ---------------------------------------------------------------------------
// Constants shared with the component (kept in sync deliberately).
// ---------------------------------------------------------------------------
const MINT_URL = "/api/admin/chapters/mint";
const HEARTBEAT_URL = "/api/video-protect/heartbeat";
const REFRESH_BUFFER_SECONDS = 30;

// Whole-second base time so computeRefreshDelay lands on an exact ms boundary.
const NOW_MS = Date.UTC(2026, 6, 11, 0, 0, 0);
const NOW_SEC = Math.floor(NOW_MS / 1000);
const TTL_SECONDS = 300;
const EXPIRES_SEC = NOW_SEC + TTL_SECONDS;
// (expires - buffer - now) * 1000 = (300 - 30) * 1000.
const REFRESH_DELAY_MS = (TTL_SECONDS - REFRESH_BUFFER_SECONDS) * 1000; // 270_000

function mintOk(): Response {
  return new Response(
    JSON.stringify({
      token: "tok-" + Math.random().toString(36).slice(2),
      expires: EXPIRES_SEC,
      hlsUrl: "https://cdn.example.com/lesson/master.m3u8",
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

// Drain the async bootstrap chain (all fetch/import/json promises are mocked to
// resolve immediately, so a handful of microtask turns fully settles it). Fake
// timers do not block microtasks, so this works with useFakeTimers active.
async function flushMicrotasks() {
  await act(async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW_MS);
  mockHlsLoadSource.mockClear();
  mockHlsAttachMedia.mockClear();
  mockHlsDestroy.mockClear();
  mockHlsIsSupported.mockReturnValue(true);
  global.fetch = vi.fn(() => Promise.resolve(mintOk()));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ChapterAuthoringPlayer — re-mint scheduling", () => {
  it("mints once on mount and attaches HLS", async () => {
    await act(async () => {
      render(<ChapterAuthoringPlayer lessonId="lesson-1" />);
    });
    await flushMicrotasks();

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(
      MINT_URL,
    );
    expect(mockHlsLoadSource).toHaveBeenCalledTimes(1);
    expect(mockHlsAttachMedia).toHaveBeenCalledTimes(1);
  });

  it("fires EXACTLY ONE re-mint at the refresh boundary (not before)", async () => {
    await act(async () => {
      render(<ChapterAuthoringPlayer lessonId="lesson-1" />);
    });
    await flushMicrotasks();
    expect(global.fetch).toHaveBeenCalledTimes(1); // initial mint only

    // Advance to JUST BEFORE the boundary — no re-mint yet.
    await act(async () => {
      vi.advanceTimersByTime(REFRESH_DELAY_MS - 1);
    });
    await flushMicrotasks();
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // Cross the boundary — exactly ONE additional mint fires.
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    await flushMicrotasks();
    expect(global.fetch).toHaveBeenCalledTimes(2);

    // The re-mint reschedules exactly one further timer — no runaway doubling.
    await act(async () => {
      vi.advanceTimersByTime(REFRESH_DELAY_MS);
    });
    await flushMicrotasks();
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it("issues ZERO heartbeat and ZERO lease calls — only the mint URL is ever hit", async () => {
    await act(async () => {
      render(<ChapterAuthoringPlayer lessonId="lesson-1" />);
    });
    await flushMicrotasks();

    // Cross two refresh boundaries to exercise the re-mint path fully.
    await act(async () => {
      vi.advanceTimersByTime(REFRESH_DELAY_MS);
    });
    await flushMicrotasks();
    await act(async () => {
      vi.advanceTimersByTime(REFRESH_DELAY_MS);
    });
    await flushMicrotasks();

    const urls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map(
      (c) => c[0],
    );
    expect(urls.length).toBeGreaterThanOrEqual(3);
    expect(urls.every((u) => u === MINT_URL)).toBe(true);
    expect(urls).not.toContain(HEARTBEAT_URL);
  });

  it("clears the outstanding re-mint timer on unmount (no re-mint after teardown)", async () => {
    let unmount: () => void = () => {};
    await act(async () => {
      const result = render(<ChapterAuthoringPlayer lessonId="lesson-1" />);
      unmount = result.unmount;
    });
    await flushMicrotasks();
    expect(global.fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      unmount();
    });

    // Advancing past the boundary must NOT fire a re-mint — the timer is gone.
    await act(async () => {
      vi.advanceTimersByTime(REFRESH_DELAY_MS * 2);
    });
    await flushMicrotasks();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("ChapterAuthoringPlayer — capture", () => {
  it("floors the live playhead and surfaces it via onCapture", async () => {
    const onCapture = vi.fn();
    await act(async () => {
      render(<ChapterAuthoringPlayer lessonId="lesson-1" onCapture={onCapture} />);
    });
    await flushMicrotasks();

    const video = screen.getByTestId("authoring-video") as HTMLVideoElement;
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      value: 42.7,
    });

    fireEvent.click(screen.getByRole("button", { name: /capture/i }));

    expect(onCapture).toHaveBeenCalledTimes(1);
    expect(onCapture).toHaveBeenCalledWith(42);
  });

  it("is a no-op (no throw) when onCapture is not provided", async () => {
    await act(async () => {
      render(<ChapterAuthoringPlayer lessonId="lesson-1" />);
    });
    await flushMicrotasks();

    const video = screen.getByTestId("authoring-video") as HTMLVideoElement;
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      value: 10.9,
    });

    expect(() =>
      fireEvent.click(screen.getByRole("button", { name: /capture/i })),
    ).not.toThrow();
  });
});
