// @vitest-environment jsdom
//
// T5 — AuthoringCoursePlayer tests.
//
// Proves the grilled authoring requirements hold when authoring is mounted
// through the SAME <CoursePlayer> frame watch uses (Q3), driven by
// createAuthoringSession() (T4) + the `capture` capability:
//   1. Add Chapter button present, disabled until stream-ready, and clicking
//      it calls onCapture with the FLOORED current second.
//   2. `C` hotkey fires onCapture(floor(currentTime)), typing-guarded (no
//      capture while an <input>/<textarea> is focused).
//   3. Stream-ready-only gate: playback opens on status==="ok" with NO
//      watermark capability involved at all.
//   4. No watermark overlay in the DOM.
//   5. No progress writes — savePosition is never called, even across
//      timeupdate / pagehide / visibilitychange.
//   6. End card OFF: after `ended`, no lesson-complete card and no
//      navigation — the video just sits paused.
//   7. onPlayheadReady emits a handle whose readPlayhead/seek/play/pause/
//      isPaused drive the real video element.
//
// Mocking mirrors course-player.test.tsx / player-core.test.tsx: hls.js and
// the token-loader factory are mocked so no real HLS runs; fetch is a vi.fn
// returning a known mint body. Unlike the watch suites, no controller mock is
// needed — createAuthoringSession()'s attach() calls setStatus("ok")
// synchronously once HLS attaches (T4), with zero heartbeat/lease.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import React from "react";

// ---------------------------------------------------------------------------
// Mock: next/navigation (PlayerCore's takenover-OK button reads useRouter();
// never exercised by authoring, but PlayerCore calls the hook unconditionally).
// ---------------------------------------------------------------------------

const mockRouterPush = vi.fn();
// PlayerCore calls useSearchParams() unconditionally (still needed for the
// ?chipVariant= composite), like the isIOS/hls mocks noted above.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
  useSearchParams: () => new URLSearchParams(),
}));

// ---------------------------------------------------------------------------
// Mock: isIOS
// ---------------------------------------------------------------------------

vi.mock("@/shared/utils/is-ios", () => ({ isIOS: vi.fn(() => false) }));

// ---------------------------------------------------------------------------
// Mock: token-ref
// ---------------------------------------------------------------------------

vi.mock("@/features/video-protect/token-ref", () => ({
  createTokenRef: vi.fn(() => ({ current: null })),
  appendToken: vi.fn((url: string) => url),
}));

// ---------------------------------------------------------------------------
// Mock: use-thumbnail-track
// ---------------------------------------------------------------------------

vi.mock("./use-thumbnail-track", () => ({
  useThumbnailTrack: vi.fn(() => () => null),
  useThumbnailPrefetch: vi.fn(() => () => []),
}));

// ---------------------------------------------------------------------------
// Mock: hls-loader
// ---------------------------------------------------------------------------

vi.mock("@/features/video-protect/hls-loader", () => ({
  createTokenLoaderConfig: vi.fn(() =>
    Promise.resolve({ loader: class FakeLoader {} }),
  ),
}));

// ---------------------------------------------------------------------------
// Mock: hls.js (dynamic import)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Mock: savePosition — the progress-write endpoint. Authoring must NEVER
// call this (grilled Q5); the "no progress writes" test asserts on the spy.
// ---------------------------------------------------------------------------

vi.mock("@/features/player/save-position", () => ({
  savePosition: vi.fn(() => Promise.resolve({ ok: true })),
}));

// ---------------------------------------------------------------------------
// matchMedia mock (read via useSyncExternalStore for touch/viewport/reduced-
// motion stores inside PlayerCore).
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Import the component AFTER mocks are declared (hoisted by vitest).
// ---------------------------------------------------------------------------

import { AuthoringCoursePlayer } from "./authoring-course-player";
import type { PlayheadHandle } from "./playback-session";
import { savePosition as mockSavePosition } from "@/features/player/save-position";
import { WATCH_COPY } from "./watch-copy";

const MINT_URL = "/api/admin/chapters/mint";

function mintOk(): Response {
  return new Response(
    JSON.stringify({
      token: "tok-" + Math.random().toString(36).slice(2),
      expires: 9999999999,
      hlsUrl: "https://cdn.example.com/lesson/master.m3u8",
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

// Drain the async mint→hls-import→attach chain. Fake timers do not block
// microtasks, so this works with useFakeTimers active (mirrors
// chapter-authoring-player.test.tsx's idiom).
async function flushMicrotasks() {
  await act(async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  });
}

async function renderAuthoring(
  props: Partial<React.ComponentProps<typeof AuthoringCoursePlayer>> = {},
) {
  const onCapture = props.onCapture ?? vi.fn();
  let result: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <AuthoringCoursePlayer lessonId="lesson-1" {...props} onCapture={onCapture} />,
    );
  });
  await flushMicrotasks();
  return { ...result!, onCapture };
}

beforeEach(() => {
  vi.useFakeTimers();
  setupMatchMedia();
  mockRouterPush.mockClear();
  mockHlsLoadSource.mockClear();
  mockHlsAttachMedia.mockClear();
  mockHlsDestroy.mockClear();
  mockHlsOn.mockClear();
  mockHlsIsSupported.mockReset();
  mockHlsIsSupported.mockReturnValue(true);
  (mockSavePosition as ReturnType<typeof vi.fn>).mockClear();
  window.localStorage.clear();
  global.fetch = vi.fn(() => Promise.resolve(mintOk()));
  // jsdom does not implement play()/pause() — stub so controls.play()/pause()
  // resolve cleanly instead of throwing "Not implemented".
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  HTMLMediaElement.prototype.pause = vi.fn(function (this: HTMLVideoElement) {
    Object.defineProperty(this, "paused", { configurable: true, value: true });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

// ===========================================================================
// Add Chapter button + capture
// ===========================================================================

describe("AuthoringCoursePlayer — Add Chapter button", () => {
  it("renders the button, disabled until the stream is ready", async () => {
    // Deliberately NOT wrapped in `await act(async () => …)` for this one
    // assertion: an async act() callback drains the microtask queue (so the
    // fully-mocked mint→hls→attach chain would race ahead of this check). A
    // synchronous render() lets us observe the pre-bootstrap disabled state
    // before any microtask from the mount effect has had a chance to run.
    const result = render(
      <AuthoringCoursePlayer lessonId="lesson-1" onCapture={vi.fn()} />,
    );
    void result;

    const button = screen.getByTestId("capture-chapter-button");
    expect(button).toBeDisabled();
    expect(button.textContent).toMatch(/add chapter/i);

    await flushMicrotasks();

    expect(button).not.toBeDisabled();
  });

  it("clicking the button calls onCapture with the FLOORED current second", async () => {
    const { onCapture } = await renderAuthoring();

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      value: 42.9,
    });

    const button = screen.getByTestId("capture-chapter-button");
    expect(button).not.toBeDisabled();
    fireEvent.click(button);

    expect(onCapture).toHaveBeenCalledTimes(1);
    expect(onCapture).toHaveBeenCalledWith(42);
  });

  it("hides while a control-bar menu is open, then fades back on close", async () => {
    await renderAuthoring();

    const button = screen.getByTestId("capture-chapter-button");
    // Visible + clickable with no menu open.
    expect(button.className).toContain("opacity-100");
    expect(button.className).toContain("pointer-events-auto");

    // Opening the Speed menu anchors a popover to the same bottom-right corner;
    // the button must step aside so it isn't covered.
    const speed = screen.getByRole("button", { name: WATCH_COPY.controlBar.speed.label });
    await act(async () => {
      fireEvent.click(speed);
    });
    expect(button.className).toContain("opacity-0");
    expect(button.className).toContain("pointer-events-none");

    // Closing the menu brings the button back.
    await act(async () => {
      fireEvent.click(speed);
    });
    expect(button.className).toContain("opacity-100");
    expect(button.className).toContain("pointer-events-auto");
  });

  it("hides while the seek preview is on screen (scrubber drag), then returns on release", async () => {
    await renderAuthoring();

    const button = screen.getByTestId("capture-chapter-button");
    expect(button.className).toContain("opacity-100");

    // Map clientX 1:1 to seconds so the drag is well-formed.
    const slider = screen.getByRole("slider", { name: WATCH_COPY.scrubber.seekAriaLabel });
    vi.spyOn(slider, "getBoundingClientRect").mockReturnValue({
      left: 0, width: 120, top: 0, right: 120, bottom: 4, height: 4,
      x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);

    // Drag start → seek-preview card appears → button steps aside.
    await act(async () => {
      fireEvent.pointerDown(slider, { clientX: 60, pointerId: 1 });
      fireEvent.pointerMove(slider, { clientX: 60, pointerId: 1 });
    });
    expect(button.className).toContain("opacity-0");
    expect(button.className).toContain("pointer-events-none");

    // Release → preview clears → button returns.
    await act(async () => {
      fireEvent.pointerUp(slider, { clientX: 60, pointerId: 1 });
    });
    expect(button.className).toContain("opacity-100");
    expect(button.className).toContain("pointer-events-auto");
  });
});

// ===========================================================================
// `C` hotkey — capture + typing guard
// ===========================================================================

describe("AuthoringCoursePlayer — `C` hotkey", () => {
  it("fires onCapture(floor(currentTime)) on KeyC", async () => {
    const { onCapture } = await renderAuthoring();

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      value: 17.4,
    });
    const container = video.parentElement as HTMLElement;

    fireEvent.keyDown(container, { code: "KeyC" });

    expect(onCapture).toHaveBeenCalledTimes(1);
    expect(onCapture).toHaveBeenCalledWith(17);
  });

  it("is typing-guarded — KeyC while an <input> is focused does NOT capture", async () => {
    const { onCapture } = await renderAuthoring();

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      value: 17.4,
    });
    const container = video.parentElement as HTMLElement;

    // Insert a live <input> as a DOM descendant of the player's interaction
    // container so the native keydown event bubbles through the same
    // ancestor chain a real title-input field would use.
    const input = document.createElement("input");
    container.appendChild(input);
    input.focus();

    fireEvent.keyDown(input, { code: "KeyC" });

    expect(onCapture).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// Stream-ready-only gate + no watermark
// ===========================================================================

describe("AuthoringCoursePlayer — gate + watermark", () => {
  it("opens playback on status===\"ok\" with no watermark capability at all", async () => {
    await renderAuthoring();

    // canPlay = status === "ok" only (no watermark term) — proven by the
    // capture button (gated on canPlay) becoming enabled with zero
    // watermark-readiness signal ever having fired.
    expect(screen.getByTestId("capture-chapter-button")).not.toBeDisabled();
  });

  it("never renders a watermark overlay", async () => {
    await renderAuthoring();

    expect(screen.queryByTestId("watermark")).toBeNull();
  });
});

// ===========================================================================
// No progress writes
// ===========================================================================

describe("AuthoringCoursePlayer — no progress writes", () => {
  it("never calls savePosition, even across timeupdate / pagehide / visibilitychange", async () => {
    await renderAuthoring();

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      value: 12,
    });
    Object.defineProperty(video, "duration", {
      configurable: true,
      value: 120,
    });

    // Repeated timeupdate ticks would arm the debounced save on watch; on
    // authoring the progress capability is absent so scheduleSavePosition
    // bails immediately every time.
    await act(async () => {
      for (let i = 0; i < 5; i++) {
        video.dispatchEvent(new Event("timeupdate"));
        vi.advanceTimersByTime(10_000);
      }
    });
    await flushMicrotasks();

    await act(async () => {
      window.dispatchEvent(new Event("pagehide"));
    });
    await act(async () => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(mockSavePosition).not.toHaveBeenCalled();

    const urls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map(
      (c) => c[0],
    );
    expect(urls.every((u) => u === MINT_URL)).toBe(true);
  });
});

// ===========================================================================
// End card OFF
// ===========================================================================

describe("AuthoringCoursePlayer — end card off", () => {
  it("shows no lesson-complete card and does not navigate after `ended`", async () => {
    await renderAuthoring();

    const video = document.querySelector("video") as HTMLVideoElement;

    await act(async () => {
      video.dispatchEvent(new Event("ended"));
    });

    expect(screen.queryByTestId("lesson-complete-card")).toBeNull();
    expect(mockRouterPush).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// PlayheadHandle emission
// ===========================================================================

describe("AuthoringCoursePlayer — onPlayheadReady", () => {
  it("emits a handle whose readPlayhead/seek/play/pause/isPaused drive the video element", async () => {
    let handle: PlayheadHandle | undefined;
    const onPlayheadReady = vi.fn((h: PlayheadHandle) => {
      handle = h;
    });

    await renderAuthoring({ onPlayheadReady });

    expect(onPlayheadReady).toHaveBeenCalled();
    expect(handle).toBeDefined();

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      value: 8.9,
      writable: true,
    });
    expect(handle!.readPlayhead()).toBe(8);

    handle!.seek(30);
    expect(video.currentTime).toBe(30);

    Object.defineProperty(video, "paused", {
      configurable: true,
      value: true,
    });
    expect(handle!.isPaused()).toBe(true);

    handle!.play();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();

    handle!.pause();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });
});
