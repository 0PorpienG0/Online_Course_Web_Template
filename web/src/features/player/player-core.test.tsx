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
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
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
      name: "Continue to next lesson",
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
      name: "Continue to next lesson",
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

describe("PlayerCore — autoPlay (PC2)", () => {
  it("autoPlay={false} does not attempt play() when the gate opens", async () => {
    await renderAndOpenGate({ autoPlay: false });

    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("autoPlay left undefined does not attempt play() (preserves pre-T2 behavior)", async () => {
    await renderAndOpenGate();

    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("autoPlay={true} attempts a best-effort play() once the gate opens", async () => {
    await renderAndOpenGate({ autoPlay: true });

    await waitFor(() => {
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    });
  });
});
