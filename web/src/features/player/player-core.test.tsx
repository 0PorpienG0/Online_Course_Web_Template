// @vitest-environment jsdom
//
// T2 — minimal PlayerCore tests for the two new callback-driven behaviors
// added for in-place lesson switching:
//   PC1 — onRequestNext (when provided) is used by the end-card "Continue"
//         button INSTEAD of router.push.
//   PC2 — autoPlay={false} suppresses the best-effort play() attempt after
//         the gate opens; autoPlay={true} attempts it.
//
// Mocking strategy mirrors course-player.test.tsx (the existing sibling
// suite covering the rest of this component's behavior) — all external I/O
// (fetch, hls.js, controller, savePosition) is mocked so only PlayerCore's
// own logic is under test.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, waitFor, fireEvent } from "@testing-library/react";
import React from "react";

const mockRouterPush = vi.fn();
// Chip composite (Phase 5) reads ?chipVariant= via useSearchParams; tests
// that care set this before rendering, everything else gets an empty param
// bag (→ resolves to the default variant).
let mockSearchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
  useSearchParams: () => mockSearchParams,
}));

let _latestStatusCallback: ((s: string) => void) | undefined;

const mockControllerAttach = vi.fn(() => vi.fn());
vi.mock("@/features/video-protect/controller", () => ({
  createProtectionController: vi.fn(
    (deps: { onStatusChange?: (s: string) => void }) => {
      _latestStatusCallback = deps.onStatusChange;
      return {
        stop: vi.fn(),
        attach: mockControllerAttach,
        beatNow: vi.fn(),
        accessCheck: vi.fn(),
        onPlay: vi.fn(),
        onPause: vi.fn(),
        onVisible: vi.fn(),
        getStatus: vi.fn(() => "idle"),
      };
    },
  ),
}));

vi.mock("@/shared/utils/is-ios", () => ({ isIOS: vi.fn(() => false) }));

vi.mock("@/features/video-protect/token-ref", () => ({
  createTokenRef: vi.fn(() => ({ current: null })),
  appendToken: vi.fn((url: string) => url),
}));

vi.mock("./use-thumbnail-track", () => ({
  useThumbnailTrack: vi.fn(() => () => null),
  useThumbnailPrefetch: vi.fn(() => () => []),
}));

vi.mock("@/features/video-protect/hls-loader", () => ({
  createTokenLoaderConfig: vi.fn(() =>
    Promise.resolve({ loader: class FakeLoader {} }),
  ),
}));

const mockHlsLoadSource = vi.fn();
const mockHlsAttachMedia = vi.fn();
const mockHlsDestroy = vi.fn();
const mockHlsOn = vi.fn();
const mockHlsIsSupported = vi.fn(() => true);

const mockHlsInstance = {
  loadSource: mockHlsLoadSource,
  attachMedia: mockHlsAttachMedia,
  destroy: mockHlsDestroy,
  on: mockHlsOn,
  startLoad: vi.fn(),
  recoverMediaError: vi.fn(),
  swapAudioCodec: vi.fn(),
  levels: [] as unknown[],
  currentLevel: -1,
  nextLevel: -1,
};

vi.mock("hls.js", () => {
  function MockHls(config?: unknown) {
    void config;
    return mockHlsInstance;
  }
  MockHls.isSupported = mockHlsIsSupported;
  MockHls.Events = {
    MANIFEST_PARSED: "hlsManifestParsed",
    LEVEL_SWITCHED: "hlsLevelSwitched",
    ERROR: "hlsError",
    FRAG_BUFFERED: "hlsFragBuffered",
    LEVEL_LOADED: "hlsLevelLoaded",
  };
  MockHls.ErrorTypes = {
    NETWORK_ERROR: "networkError",
    MEDIA_ERROR: "mediaError",
    OTHER_ERROR: "otherError",
  };
  return { default: MockHls };
});

vi.mock("@/features/player/save-position", () => ({
  savePosition: vi.fn(() => Promise.resolve({ ok: true })),
}));

function setupMatchMedia() {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

import { PlayerCore, type PlayerCoreProps } from "./player-core";
import { createWatchSession } from "./watch-session";
import { savePosition } from "@/features/player/save-position";
import { WATCH_COPY } from "./watch-copy";

const mockSavePosition = vi.mocked(savePosition);

// T3 — PlayerCore now takes an injected `session` + capability bundles
// instead of the flat watch props (name/email/maskedId/seed/
// initialPositionSeconds/nextLessonId/onRequestNext/onCommitPosition). These
// tests exercise PlayerCore exactly as CoursePlayer's watch default wires it:
// createWatchSession() (mint via the same mocked fetch, attach via the same
// mocked createProtectionController) + a watermark capability so canPlay
// still requires watermarkReady, matching pre-T3 behavior byte-for-byte.
const BASE_PROPS: PlayerCoreProps = {
  lessonId: "lesson-1",
  session: createWatchSession(),
  watermark: {
    name: "Alice Example",
    email: "alice@example.com",
    maskedId: "ID ••• ••• 4242",
    seed: "seed-1",
  },
  isFullscreen: false,
  isPseudoFullscreen: false,
  toggleFullscreen: vi.fn(),
  exitFullscreen: vi.fn(),
};

function mintOkResponse() {
  return new Response(
    JSON.stringify({
      token: "tok",
      expires: 9999999999,
      hlsUrl: "https://cdn.example.com/video.m3u8",
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

beforeEach(() => {
  setupMatchMedia();
  mockRouterPush.mockClear();
  mockSearchParams = new URLSearchParams();
  mockControllerAttach.mockClear();
  mockControllerAttach.mockReturnValue(vi.fn());
  mockHlsLoadSource.mockClear();
  mockHlsAttachMedia.mockClear();
  mockHlsDestroy.mockClear();
  mockHlsOn.mockClear();
  mockHlsIsSupported.mockReset();
  mockHlsIsSupported.mockReturnValue(true);
  _latestStatusCallback = undefined;
  window.localStorage.clear();
  global.fetch = vi.fn(() => Promise.resolve(mintOkResponse()));
  // jsdom does not implement play()/pause() — stub so controls.play() calls
  // resolve cleanly instead of throwing "Not implemented".
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  HTMLMediaElement.prototype.pause = vi.fn();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

async function renderAndOpenGate(props: Partial<PlayerCoreProps> = {}) {
  let result: ReturnType<typeof render>;
  await act(async () => {
    result = render(<PlayerCore {...BASE_PROPS} {...props} />);
  });
  await waitFor(() => {
    expect(mockHlsLoadSource).toHaveBeenCalled();
  });
  await act(async () => {
    _latestStatusCallback?.("ok");
  });
  return result!;
}

// ===========================================================================
// PC1 — onRequestNext used instead of router.push
// ===========================================================================

describe("PlayerCore — onRequestNext (PC1)", () => {
  it("Continue calls onRequestNext(nextLessonId) instead of router.push when provided", async () => {
    const onRequestNext = vi.fn();
    await renderAndOpenGate({
      endCard: { nextLessonId: "lesson-2", onRequestNext },
    });

    const video = document.querySelector("video");
    expect(video).not.toBeNull();
    await act(async () => {
      video!.dispatchEvent(new Event("ended"));
    });

    const continueBtn = screen.getByRole("button", {
      name: WATCH_COPY.endCard.continueNext,
    });
    await act(async () => {
      fireEvent.click(continueBtn);
    });

    expect(onRequestNext).toHaveBeenCalledWith("lesson-2");
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("Continue falls back to router.push when onRequestNext is absent (pre-T2 behavior)", async () => {
    await renderAndOpenGate({ endCard: { nextLessonId: "lesson-2" } });

    const video = document.querySelector("video");
    await act(async () => {
      video!.dispatchEvent(new Event("ended"));
    });

    const continueBtn = screen.getByRole("button", {
      name: WATCH_COPY.endCard.continueNext,
    });
    await act(async () => {
      fireEvent.click(continueBtn);
    });

    expect(mockRouterPush).toHaveBeenCalledWith("/watch/lesson-2");
  });
});

// ===========================================================================
// PC2 — autoPlay
// ===========================================================================

describe("PlayerCore — autoPlay (PC2 — Fix 2 two-stage autoplay)", () => {
  it("autoPlay={false} does not attempt play() when the gate opens", async () => {
    await renderAndOpenGate({ autoPlay: false });

    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("autoPlay left undefined does not attempt play() (only autoPlay === true triggers it)", async () => {
    await renderAndOpenGate();

    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("autoPlay={true}: unmuted play() succeeds — plays once, stays unmuted, no unmute chip", async () => {
    await renderAndOpenGate({ autoPlay: true });

    await waitFor(() => {
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    });
    const video = document.querySelector("video") as HTMLVideoElement;
    expect(video.muted).toBe(false);
    expect(screen.queryByTestId("unmute-chip")).not.toBeInTheDocument();
  });

  it("autoPlay={true}: unmuted play() blocked — retries muted and shows the auto-clearing unmute chip", async () => {
    const playMock = vi
      .fn()
      .mockImplementationOnce(() =>
        Promise.reject(new DOMException("blocked", "NotAllowedError")),
      )
      .mockImplementationOnce(() => Promise.resolve());
    HTMLMediaElement.prototype.play = playMock;

    // Mirrors the F21 save-failure-chip pattern: open the gate under REAL
    // timers (renderAndOpenGate's own waitFor needs them), then switch to
    // fake timers BEFORE the event that arms the chip's auto-clear timeout —
    // here that's firing the "ok" status callback itself, since PlayerCore's
    // autoplay effect (and its attemptAutoplay().then chip-arming callback)
    // only runs once canPlay flips true. Switching to fake timers only
    // AFTER the chip already appeared would leave its setTimeout scheduled
    // on the real clock, unreachable by vi.advanceTimersByTimeAsync.
    await act(async () => {
      render(<PlayerCore {...BASE_PROPS} autoPlay={true} />);
    });
    await waitFor(() => {
      expect(mockHlsLoadSource).toHaveBeenCalled();
    });

    vi.useFakeTimers();
    try {
      await act(async () => {
        _latestStatusCallback?.("ok");
      });

      expect(screen.getByTestId("unmute-chip")).toBeInTheDocument();
      const video = document.querySelector("video") as HTMLVideoElement;
      expect(video.muted).toBe(true);
      expect(playMock).toHaveBeenCalledTimes(2);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(screen.queryByTestId("unmute-chip")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clicking the unmute chip unmutes the video and hides the chip immediately", async () => {
    const playMock = vi
      .fn()
      .mockImplementationOnce(() =>
        Promise.reject(new DOMException("blocked", "NotAllowedError")),
      )
      .mockImplementationOnce(() => Promise.resolve());
    HTMLMediaElement.prototype.play = playMock;

    await renderAndOpenGate({ autoPlay: true });

    const chip = await waitFor(() => screen.getByTestId("unmute-chip"));
    const video = document.querySelector("video") as HTMLVideoElement;
    expect(video.muted).toBe(true);

    await act(async () => {
      fireEvent.click(chip);
    });

    expect(video.muted).toBe(false);
    expect(screen.queryByTestId("unmute-chip")).not.toBeInTheDocument();
  });
});

// ===========================================================================
// F21 — sustained save-failure chip
//
// A silent save-position write can fail forever with zero user feedback.
// After 3 CONSECUTIVE true write-errors during ACTIVE PLAYBACK (the
// throttled in-play save, armed off `timeupdate` via scheduleSavePosition),
// a quiet chip appears. It clears on the next success. Errors from the
// untracked call sites (pagehide/visibilitychange/unmount lifecycle flush,
// and the end-of-video completion write) never count toward the threshold —
// those aren't "active playback" and have no UI surface to report through.
//
// Mirrors CP25's pattern in course-player.test.tsx: open the gate under real
// timers first (renderAndOpenGate's internal waitFor needs them), THEN
// switch to fake timers to control the SAVE_DEBOUNCE_MS throttle.
// ===========================================================================

// Mirrors player-core.tsx's internal SAVE_DEBOUNCE_MS (not exported).
const SAVE_DEBOUNCE_MS = 10_000;

async function driveTrackedSaveCycle(video: HTMLVideoElement, currentTime: number) {
  video.currentTime = currentTime;
  await act(async () => {
    video.dispatchEvent(new Event("timeupdate"));
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS);
  });
}

describe("PlayerCore — sustained save-failure chip (F21)", () => {
  beforeEach(() => {
    mockSavePosition.mockReset();
    mockSavePosition.mockResolvedValue({ ok: true });
  });

  it("chip appears after 3 consecutive in-play save errors during active playback", async () => {
    mockSavePosition.mockResolvedValue({ ok: false, kind: "error" });
    await renderAndOpenGate({ progress: { initialPositionSeconds: 0 } });
    const video = document.querySelector("video") as HTMLVideoElement;

    vi.useFakeTimers();
    try {
      expect(
        screen.queryByTestId("save-failure-chip"),
      ).not.toBeInTheDocument();

      await driveTrackedSaveCycle(video, 10);
      await driveTrackedSaveCycle(video, 20);
      expect(
        screen.queryByTestId("save-failure-chip"),
      ).not.toBeInTheDocument();

      await driveTrackedSaveCycle(video, 30);
      expect(screen.getByTestId("save-failure-chip")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("Fix 3c: sits in the top-left slot (left-3 top-3) freed by the relocated budget chip", async () => {
    mockSavePosition.mockResolvedValue({ ok: false, kind: "error" });
    await renderAndOpenGate({ progress: { initialPositionSeconds: 0 } });
    const video = document.querySelector("video") as HTMLVideoElement;

    vi.useFakeTimers();
    try {
      await driveTrackedSaveCycle(video, 10);
      await driveTrackedSaveCycle(video, 20);
      await driveTrackedSaveCycle(video, 30);
      const chip = screen.getByTestId("save-failure-chip");
      expect(chip.className).toContain("left-3");
      expect(chip.className).toContain("top-3");
      expect(chip.className).not.toContain("top-12");
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears after a later successful tracked save", async () => {
    mockSavePosition.mockResolvedValue({ ok: false, kind: "error" });
    await renderAndOpenGate({ progress: { initialPositionSeconds: 0 } });
    const video = document.querySelector("video") as HTMLVideoElement;

    vi.useFakeTimers();
    try {
      await driveTrackedSaveCycle(video, 10);
      await driveTrackedSaveCycle(video, 20);
      await driveTrackedSaveCycle(video, 30);
      expect(screen.getByTestId("save-failure-chip")).toBeInTheDocument();

      mockSavePosition.mockResolvedValue({ ok: true });
      await driveTrackedSaveCycle(video, 40);

      expect(
        screen.queryByTestId("save-failure-chip"),
      ).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does NOT count errors from the pagehide/visibilitychange lifecycle flush (untracked)", async () => {
    mockSavePosition.mockResolvedValue({ ok: false, kind: "error" });
    await renderAndOpenGate({ progress: { initialPositionSeconds: 0 } });
    const video = document.querySelector("video") as HTMLVideoElement;

    // Live video element stays attached; flushSavePosition reads currentTime
    // directly off it, so no timeupdate is needed to arm this path — pagehide
    // calls flushSavePosition() (untracked) straight away.
    video.currentTime = 50;

    for (let i = 0; i < 3; i++) {
      await act(async () => {
        window.dispatchEvent(new Event("pagehide"));
      });
    }

    expect(mockSavePosition).toHaveBeenCalled();
    expect(
      screen.queryByTestId("save-failure-chip"),
    ).not.toBeInTheDocument();
  });

  it("does NOT count an error from the end-of-video completion write (untracked)", async () => {
    mockSavePosition.mockResolvedValue({ ok: false, kind: "error" });
    await renderAndOpenGate({
      progress: { initialPositionSeconds: 0 },
      endCard: { nextLessonId: undefined },
    });
    const video = document.querySelector("video") as HTMLVideoElement;

    await act(async () => {
      video.dispatchEvent(new Event("ended"));
    });

    expect(mockSavePosition).toHaveBeenCalledTimes(1);
    const [calledLessonId, , , calledCompleted] = mockSavePosition.mock.calls[0];
    expect(calledLessonId).toBe("lesson-1");
    expect(calledCompleted).toBe(true);
    expect(
      screen.queryByTestId("save-failure-chip"),
    ).not.toBeInTheDocument();
  });

  it("does NOT count an error from the unmount-cleanup flush (untracked) and does not crash", async () => {
    mockSavePosition.mockResolvedValue({ ok: false, kind: "error" });
    const result = await renderAndOpenGate({
      progress: { initialPositionSeconds: 0 },
    });
    const video = document.querySelector("video") as HTMLVideoElement;
    video.currentTime = 70;
    // The unmount-cleanup flush runs after React has already detached
    // videoRef.current, so it falls back to lastPositionRef — which is only
    // kept fresh by timeupdate. Drive one so the snapshot isn't still {0, null}.
    await act(async () => {
      video.dispatchEvent(new Event("timeupdate"));
    });

    await act(async () => {
      result.unmount();
    });

    expect(mockSavePosition).toHaveBeenCalled();
  });

  it("suppresses the chip while a terminal overlay is showing, even with a sustained failure streak", async () => {
    mockSavePosition.mockResolvedValue({ ok: false, kind: "error" });
    await renderAndOpenGate({ progress: { initialPositionSeconds: 0 } });
    const video = document.querySelector("video") as HTMLVideoElement;

    vi.useFakeTimers();
    try {
      await driveTrackedSaveCycle(video, 10);
      await driveTrackedSaveCycle(video, 20);
      await driveTrackedSaveCycle(video, 30);
      expect(screen.getByTestId("save-failure-chip")).toBeInTheDocument();

      // Force a terminal status (e.g. watch-time cap) — the full-screen
      // terminal overlay must win over the quiet failure chip.
      await act(async () => {
        _latestStatusCallback?.("capped");
      });

      expect(
        screen.queryByTestId("save-failure-chip"),
      ).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
