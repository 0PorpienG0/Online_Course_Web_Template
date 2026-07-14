// @vitest-environment jsdom
//
// Lane D — CoursePlayer component tests.
//
// Strategy: test the component's visible behaviour. All external I/O (fetch,
// hls.js, controller, savePosition) is mocked. No network or timer leaks.
//
// Test plan:
//   CP1 — canPlay composition: watermark gate + status gate both required.
//   CP2 — Three fail-closed layers for watermarkReady.
//   CP3 — Mint-bootstrap success: 200 → loadSource called + controller started.
//   CP4 — Bootstrap failure: non-200 → terminal message shown + watermark present.
//   CP5 — Status UI: reconnecting → banner; loggedout/capped/ended → terminal.
//   CP6 — Speed controls rendered.
//
// Bootstrap async chain (inside mount useEffect):
//   fetch("/api/video-protect/mint") → import("hls.js") →
//   createTokenLoaderConfig → new Hls → controller → start()
//
// The chain uses real async/await. We drain it with waitFor() so the tests
// don't race.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  act,
  waitFor,
  fireEvent,
  within,
} from "@testing-library/react";
import React from "react";

// ---------------------------------------------------------------------------
// Mock: next/navigation (A4 — OK button on the takenover terminal overlay
// navigates via useRouter().push()).
// ---------------------------------------------------------------------------

const mockRouterPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

// ---------------------------------------------------------------------------
// Shared mutable callback holder.
// Must be stable across mocks so tests can invoke it after render.
// ---------------------------------------------------------------------------

let _latestStatusCallback: ((s: string) => void) | undefined;

// ---------------------------------------------------------------------------
// Mock: controller
// ---------------------------------------------------------------------------

const mockControllerBeatNow = vi.fn();
const mockControllerAccessCheck = vi.fn();
const mockControllerStop = vi.fn();
const mockControllerAttach = vi.fn(() => vi.fn());

vi.mock("@/features/video-protect/controller", () => ({
  createProtectionController: vi.fn(
    (deps: { onStatusChange?: (s: string) => void }) => {
      _latestStatusCallback = deps.onStatusChange;
      return {
        stop: mockControllerStop,
        attach: mockControllerAttach,
        beatNow: mockControllerBeatNow,
        accessCheck: mockControllerAccessCheck,
        onPlay: vi.fn(),
        onPause: vi.fn(),
        onVisible: vi.fn(),
        getStatus: vi.fn(() => "idle"),
      };
    },
  ),
}));

// ---------------------------------------------------------------------------
// Mock: token-ref
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Mock: isIOS (H3 — iOS suppresses the graduated-volume keyboard shortcuts;
// Mute keeps working). Default false so all pre-existing tests keep
// exercising the non-iOS path.
// ---------------------------------------------------------------------------

vi.mock("@/shared/utils/is-ios", () => ({ isIOS: vi.fn(() => false) }));

vi.mock("@/features/video-protect/token-ref", () => ({
  // createTokenRef is no longer imported by CoursePlayer (it now lifts the token
  // cell to a useRef), but the mock is kept harmlessly in case other mocked
  // collaborators reference it.
  createTokenRef: vi.fn(() => ({ current: null })),
  // appendToken IS imported and called directly by CoursePlayer's warm-on-ready
  // effect (course-player.tsx). Stub it as a passthrough so that path never
  // throws if a test drives loadedmetadata after the mint seeds hlsUrl.
  appendToken: vi.fn((url: string) => url),
}));

// ---------------------------------------------------------------------------
// Mock: use-thumbnail-track
//
// useThumbnailTrack imports appendToken from @/features/video-protect/token-ref.
// We mock the hook entirely rather than let the real one run: its own behaviour
// is covered by use-thumbnail-track.test.ts, and here we only need a stable
// no-op resolver so CoursePlayer can pass it down to ControlBar without side
// effects (no Image() warming, no token reads).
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
const mockHlsStartLoad = vi.fn();
const mockHlsRecoverMediaError = vi.fn();
const mockHlsSwapAudioCodec = vi.fn();
// Spy on the constructor config (decision D4 — tuned hls.js config).
const mockHlsConstructor = vi.fn();
// isSupported gate (decision D5). Default true; tests flip it to false.
const mockHlsIsSupported = vi.fn(() => true);
// Tracks the last value written to currentLevel / nextLevel so D3 can assert
// manual quality uses nextLevel (no-flush) and Auto uses currentLevel = -1.
// The vi.fn setter spies let tests assert WHICH property was written (manual
// pick must NOT touch currentLevel; Auto must write currentLevel = -1).
const mockHlsLevelWrites = { currentLevel: -1, nextLevel: -1 };
const mockSetCurrentLevel = vi.fn();
const mockSetNextLevel = vi.fn();

// A SINGLE shared instance so tests can observe property writes (nextLevel /
// currentLevel) made by the component, which holds the instance in a private
// ref. Reset in beforeEach.
const mockHlsInstance = {
  loadSource: mockHlsLoadSource,
  attachMedia: mockHlsAttachMedia,
  destroy: mockHlsDestroy,
  on: mockHlsOn,
  startLoad: mockHlsStartLoad,
  recoverMediaError: mockHlsRecoverMediaError,
  swapAudioCodec: mockHlsSwapAudioCodec,
  levels: [] as unknown[],
  get currentLevel() {
    return mockHlsLevelWrites.currentLevel;
  },
  set currentLevel(v: number) {
    mockHlsLevelWrites.currentLevel = v;
    mockSetCurrentLevel(v);
  },
  get nextLevel() {
    return mockHlsLevelWrites.nextLevel;
  },
  set nextLevel(v: number) {
    mockHlsLevelWrites.nextLevel = v;
    mockSetNextLevel(v);
  },
};

/**
 * Find and invoke the handler the component registered for a given Hls event
 * via hls.on(eventName, handler). Returns false if no handler was registered.
 */
function fireHlsEvent(eventName: string, data: unknown): boolean {
  const call = mockHlsOn.mock.calls.find((c) => c[0] === eventName);
  if (!call) return false;
  (call[1] as (event: string, data: unknown) => void)(eventName, data);
  return true;
}

vi.mock("hls.js", () => {
  // Must use a real function (not arrow) so `new MockHls(...)` works.
  function MockHls(config?: unknown) {
    mockHlsConstructor(config);
    return mockHlsInstance;
  }
  MockHls.isSupported = mockHlsIsSupported;
  // Event-name constants read by CoursePlayer (hls.on(Hls.Events.*)).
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
// Mock: savePosition
// ---------------------------------------------------------------------------

vi.mock("@/features/player/save-position", () => ({
  savePosition: vi.fn(() => Promise.resolve({ ok: true })),
}));

// ---------------------------------------------------------------------------
// matchMedia mock
// ---------------------------------------------------------------------------

function setupMatchMedia(prefersReducedMotion = false) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches:
        prefersReducedMotion &&
        query.includes("prefers-reduced-motion: reduce"),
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

/**
 * Variant for the touch/viewport tests: `matches` is computed per-query via the
 * supplied predicate, so a test can declare exactly which media queries are
 * "true" — e.g. `(pointer: coarse)` for touch and/or `(max-width: 768px)` for a
 * narrow viewport. Mirrors the SSR-safe stores in course-player (coarse pointer
 * + viewport-narrow), both read via useSyncExternalStore.
 */
function setupMatchMediaMatching(matches: (query: string) => boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: matches(query),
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
import { CoursePlayer, type CoursePlayerProps } from "./course-player";
import { useThumbnailTrack } from "./use-thumbnail-track";
import { savePosition } from "@/features/player/save-position";
import { isIOS } from "@/shared/utils/is-ios";

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const VALID_PROPS = {
  lessonId: "lesson-abc-123",
  name: "Alice Example",
  email: "alice@example.com",
  maskedId: "ID ••• ••• 4242",
  seed: "session-seed-001",
  initialPositionSeconds: 0,
};

function mintOkResponse(hlsUrl = "https://cdn.example.com/video.m3u8") {
  return new Response(
    JSON.stringify({ token: "tok_abc", expires: 9999999999, hlsUrl }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function mintFailResponse(
  status: number,
  body: Record<string, unknown> = { ok: false },
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  setupMatchMedia();
  mockRouterPush.mockClear();
  mockControllerBeatNow.mockClear();
  mockControllerAccessCheck.mockClear();
  mockControllerStop.mockClear();
  mockControllerAttach.mockClear();
  mockControllerAttach.mockReturnValue(vi.fn());
  mockHlsLoadSource.mockClear();
  mockHlsAttachMedia.mockClear();
  mockHlsDestroy.mockClear();
  mockHlsOn.mockClear();
  mockHlsStartLoad.mockClear();
  mockHlsRecoverMediaError.mockClear();
  mockHlsSwapAudioCodec.mockClear();
  mockHlsConstructor.mockClear();
  mockHlsIsSupported.mockReset();
  mockHlsIsSupported.mockReturnValue(true);
  mockHlsLevelWrites.currentLevel = -1;
  mockHlsLevelWrites.nextLevel = -1;
  mockSetCurrentLevel.mockClear();
  mockSetNextLevel.mockClear();
  _latestStatusCallback = undefined;
  // Speed preference persists to localStorage; isolate each test.
  window.localStorage.clear();
  // Default fetch: 200 ok.
  global.fetch = vi.fn(() => Promise.resolve(mintOkResponse()));
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

// ---------------------------------------------------------------------------
// Helper: render + wait for bootstrap chain to complete.
// Uses waitFor so we don't need to know the exact number of microtask ticks.
// ---------------------------------------------------------------------------
async function renderAndWaitForBootstrap(
  props: CoursePlayerProps = VALID_PROPS,
  expectSuccess = true,
) {
  let result: ReturnType<typeof render>;
  await act(async () => {
    result = render(<CoursePlayer {...props} />);
  });

  if (expectSuccess) {
    // Wait for the HLS loadSource call as the signal that bootstrap completed.
    await waitFor(() => {
      expect(mockHlsLoadSource).toHaveBeenCalled();
    }, { timeout: 3000 });
  } else {
    // For failure cases, wait for fetch to have been called.
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalled();
    }, { timeout: 3000 });
    // Then drain remaining micro-tasks.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  return result!;
}

// ===========================================================================
// CP1 — canPlay composition
// ===========================================================================

describe("CoursePlayer — canPlay composition (CP1)", () => {
  it("play button disabled when watermark not ready (empty identity + status idle)", async () => {
    // Empty identity → overlay onError → watermarkReady stays false.
    global.fetch = vi.fn(() => Promise.resolve(mintFailResponse(500)));

    await act(async () => {
      render(<CoursePlayer {...VALID_PROPS} name="" email="" maskedId="" />);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const playBtn = screen.getByRole("button", { name: /play/i });
    expect(playBtn).toBeDisabled();
  });

  it("play button disabled when watermark ready but status is idle (not ok)", async () => {
    // Valid props, 200 mint → watermarkReady=true.
    // But no status callback fires → status stays "idle" → canPlay = false.
    await renderAndWaitForBootstrap();

    const playBtn = screen.getByRole("button", { name: /play/i });
    expect(playBtn).toBeDisabled();
  });

  it("play button enabled when watermark ready AND status is ok", async () => {
    await renderAndWaitForBootstrap();

    // Simulate controller reporting "ok".
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    // With the gate open and the video paused there are now TWO play controls:
    // the control-bar button and the center click-layer button. Both should be
    // enabled.
    const playButtons = screen.getAllByRole("button", { name: /play/i });
    expect(playButtons.length).toBeGreaterThan(0);
    for (const btn of playButtons) expect(btn).not.toBeDisabled();
  });
});

// ===========================================================================
// CP2 — Three fail-closed layers
// ===========================================================================

describe("CoursePlayer — fail-closed layers (CP2)", () => {
  it("layer 1: onError (missing identity) keeps canPlay false even when status=ok", async () => {
    // Empty identity → overlay onError → watermarkReady=false.
    // Status=ok via callback should not help.
    global.fetch = vi.fn(() => Promise.resolve(mintFailResponse(500)));

    await act(async () => {
      render(<CoursePlayer {...VALID_PROPS} name="" email="" maskedId="" />);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Even if status somehow became "ok", watermark not ready → still disabled.
    await act(async () => {
      // _latestStatusCallback may be undefined (controller not created on fail),
      // so we just check the play button is still disabled.
      _latestStatusCallback?.("ok");
    });

    const playBtn = screen.getByRole("button", { name: /play/i });
    expect(playBtn).toBeDisabled();
  });

  it("layer 3: play button disabled by default (before any overlay signal)", () => {
    // Synchronous render — effects haven't run yet.
    render(<CoursePlayer {...VALID_PROPS} />);
    const playBtn = screen.getByRole("button", { name: /play/i });
    expect(playBtn).toBeDisabled();
  });
});

// ===========================================================================
// CP3 — Mint-bootstrap success
// ===========================================================================

describe("CoursePlayer — mint-bootstrap success (CP3)", () => {
  it("POSTs to /api/video-protect/mint with the lessonId on mount", async () => {
    const mockFetch = vi.fn(() => Promise.resolve(mintOkResponse()));
    global.fetch = mockFetch;

    await renderAndWaitForBootstrap();

    expect(mockFetch).toHaveBeenCalledWith(
      "/api/video-protect/mint",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ lessonId: VALID_PROPS.lessonId }),
      }),
    );
  });

  it("calls hls.loadSource with the hlsUrl from the 200 mint response", async () => {
    const hlsUrl = "https://cdn.example.com/my-video.m3u8";
    global.fetch = vi.fn(() => Promise.resolve(mintOkResponse(hlsUrl)));

    await renderAndWaitForBootstrap(
      { ...VALID_PROPS },
      true,
    );

    expect(mockHlsLoadSource).toHaveBeenCalledWith(hlsUrl);
  });

  it("fires one immediate access beat after successful mint (no interval armed at mount)", async () => {
    global.fetch = vi.fn(() => Promise.resolve(mintOkResponse()));

    await renderAndWaitForBootstrap();

    // Mount confirms access with a single accessCheck() (resets the server clock
    // so the idle gap before the first play isn't counted); the interval is armed
    // only by the play event (via attach), never at mount — that was the drain bug.
    expect(mockControllerAccessCheck).toHaveBeenCalledTimes(1);
    // And NOT a normal beatNow() — that would advance the watch clock at mount.
    expect(mockControllerBeatNow).not.toHaveBeenCalled();
  });

  it("attaches the controller to a video element", async () => {
    global.fetch = vi.fn(() => Promise.resolve(mintOkResponse()));

    await renderAndWaitForBootstrap();

    expect(mockControllerAttach).toHaveBeenCalledTimes(1);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const attachArg = (mockControllerAttach.mock.calls[0] as any[])?.[0];
    expect(attachArg).toBeInstanceOf(HTMLVideoElement);
  });

  it("calls hls.attachMedia with the video element", async () => {
    global.fetch = vi.fn(() => Promise.resolve(mintOkResponse()));

    await renderAndWaitForBootstrap();

    expect(mockHlsAttachMedia).toHaveBeenCalledTimes(1);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((mockHlsAttachMedia.mock.calls[0] as any[])?.[0]).toBeInstanceOf(HTMLVideoElement);
  });
});

// ===========================================================================
// CP4 — Bootstrap failure
// ===========================================================================

describe("CoursePlayer — bootstrap failure (CP4)", () => {
  it("500 → shows 'Video unavailable' message + F12 'Back to course' button → /courses", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(500, { ok: false, reason: "misconfigured" })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByText(/video unavailable/i)).toBeInTheDocument();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to course" }));
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/courses");
  });

  it("500 → data-testid='watermark' STILL present (E2E contract)", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(500, { ok: false, reason: "misconfigured" })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByTestId("watermark")).toBeInTheDocument();
    });
  });

  it("401 → shows 'logged out' message + F12 'Sign in again' button → /login", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(401, { ok: false })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByText(/logged out/i)).toBeInTheDocument();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/login");
  });

  it("403 capped → shows 'watch time' message + F12 'Back to course' button → /courses", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(403, { ok: false, reason: "capped" })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByText(/watch time/i)).toBeInTheDocument();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to course" }));
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/courses");
  });

  it("403 expired → shows 'expired' message + F12 'Back to course' button → /courses", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(403, { ok: false, reason: "expired" })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByText(/expired/i)).toBeInTheDocument();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to course" }));
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/courses");
  });

  it("403 none → shows 'No access' message + F12 'Back to course' button → /courses", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(403, { ok: false, reason: "none" })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByText(/no access/i)).toBeInTheDocument();
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to course" }));
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/courses");
  });

  it("bootstrap failure does NOT beat the controller", async () => {
    global.fetch = vi.fn(() => Promise.resolve(mintFailResponse(500)));

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    // Small delay to ensure no async continuation beat the controller.
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockControllerAccessCheck).not.toHaveBeenCalled();
    expect(mockControllerBeatNow).not.toHaveBeenCalled();
  });

  it("bootstrap failure does NOT call hls.loadSource", async () => {
    global.fetch = vi.fn(() => Promise.resolve(mintFailResponse(500)));

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockHlsLoadSource).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// CP5 — Status UI during playback
// ===========================================================================

describe("CoursePlayer — status UI (CP5)", () => {
  it("reconnecting → shows a non-blocking reconnecting banner", async () => {
    await renderAndWaitForBootstrap();

    await act(async () => {
      _latestStatusCallback?.("reconnecting");
    });

    expect(screen.getByText(/reconnecting/i)).toBeInTheDocument();
  });

  it("loggedout → shows terminal message", async () => {
    await renderAndWaitForBootstrap();

    await act(async () => {
      _latestStatusCallback?.("loggedout");
    });

    expect(screen.getByText(/logged out/i)).toBeInTheDocument();
  });

  it("capped → shows terminal message + honest help copy + still has 'Back to course' (Q5 — display + copy only, no extend lever)", async () => {
    await renderAndWaitForBootstrap();

    await act(async () => {
      _latestStatusCallback?.("capped");
    });

    expect(screen.getByText(/watch time/i)).toBeInTheDocument();
    expect(
      screen.getByText("Contact your tutor if you need more time.", { exact: false }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Back to course" }),
    ).toBeInTheDocument();
  });

  it("ended → shows terminal message", async () => {
    await renderAndWaitForBootstrap();

    await act(async () => {
      _latestStatusCallback?.("ended");
    });

    expect(screen.getByText(/ended|expired/i)).toBeInTheDocument();
  });
});

// ===========================================================================
// CP6 — Speed controls (pill + popover via ControlBar)
// ===========================================================================

describe("CoursePlayer — speed controls (CP6)", () => {
  it("renders the speed pill showing the current rate (1×)", async () => {
    await act(async () => {
      render(<CoursePlayer {...VALID_PROPS} />);
    });

    // The pill button has aria-label="Speed" and shows the rate in its text.
    const pill = screen.getByRole("button", { name: "Speed" });
    expect(pill).toBeInTheDocument();
    expect(pill.textContent).toContain("1×");
  });

  it("the speed panel is not rendered before the pill is clicked", async () => {
    await act(async () => {
      render(<CoursePlayer {...VALID_PROPS} />);
    });

    expect(
      screen.queryAllByRole("slider", { name: "Playback speed" }),
    ).toHaveLength(0);
  });

  it("opens the rich panel with the five preset chips when the pill is clicked", async () => {
    await act(async () => {
      render(<CoursePlayer {...VALID_PROPS} />);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speed" }));
    });

    // The panel renders in two responsive containers (popover + mobile sheet),
    // so each control appears more than once — assert at least one of each.
    expect(
      screen.getAllByRole("slider", { name: "Playback speed" }).length,
    ).toBeGreaterThanOrEqual(1);
    for (const rate of ["1", "1.25", "1.5", "2", "3"]) {
      expect(
        screen.getAllByRole("button", { name: `Set speed to ${rate}` }).length,
      ).toBeGreaterThanOrEqual(1);
    }
    // The old 0.5 option no longer exists.
    expect(screen.queryByRole("button", { name: "Set speed to 0.5" })).toBeNull();
  });

  it("hydrates the initial rate from localStorage", async () => {
    window.localStorage.setItem("player:playbackRate", "1.5");

    await act(async () => {
      render(<CoursePlayer {...VALID_PROPS} />);
    });

    // The pill reflects the stored rate after the post-mount hydrate effect.
    expect(
      screen.getByRole("button", { name: "Speed" }).textContent,
    ).toContain("1.5×");
  });

  it("ignores an out-of-range stored rate and falls back to 1×", async () => {
    window.localStorage.setItem("player:playbackRate", "9");

    await act(async () => {
      render(<CoursePlayer {...VALID_PROPS} />);
    });

    expect(
      screen.getByRole("button", { name: "Speed" }).textContent,
    ).toContain("1×");
  });

  it("persists a newly selected rate to localStorage", async () => {
    await act(async () => {
      render(<CoursePlayer {...VALID_PROPS} />);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Speed" }));
    });
    await act(async () => {
      fireEvent.click(
        screen.getAllByRole("button", { name: "Set speed to 1.5" })[0],
      );
    });

    expect(window.localStorage.getItem("player:playbackRate")).toBe("1.5");
  });
});

// ===========================================================================
// CP7 — Play/Pause aria-label toggle
// ===========================================================================

describe("CoursePlayer — play/pause label toggle (CP7)", () => {
  it("play button aria-label flips from 'Play' to 'Pause' when a play event fires", async () => {
    await renderAndWaitForBootstrap();

    // Enable canPlay by simulating the controller reporting "ok".
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    // Confirm play controls are present and enabled (tests CP1/CP2 gate). With
    // the gate open and paused, both the control-bar and center play buttons
    // exist; assert all are enabled.
    const playButtons = screen.getAllByRole("button", { name: /play/i });
    expect(playButtons.length).toBeGreaterThan(0);
    for (const btn of playButtons) expect(btn).not.toBeDisabled();

    // Dispatch a native "play" event on the video element so usePlayerControls
    // mirrors isPlaying → true and the aria-label flips to "Pause".
    const video = document.querySelector("video");
    expect(video).not.toBeNull();
    await act(async () => {
      video!.dispatchEvent(new Event("play"));
    });

    // The button should now be labelled "Pause".
    expect(screen.getByRole("button", { name: /pause/i })).toBeInTheDocument();
  });
});

// ===========================================================================
// CP8 — Seek flash routed through the single choke point
// ===========================================================================

describe("CoursePlayer — seek flash (CP8)", () => {
  it("a keyboard seek shows the seek flash when the gate is open", async () => {
    await renderAndWaitForBootstrap();
    // Open the gate (watermark ready + status ok).
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    expect(video).not.toBeNull();
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      // Handler matches e.code (layout-independent), not e.key.
      fireEvent.keyDown(container, { code: "ArrowRight" });
    });

    const flash = screen.getByTestId("player-flash");
    expect(flash).toHaveAttribute("data-flash", "seek-forward");
  });

  it("a letter shortcut fires under a non-Latin layout (Thai: e.key is a Thai char, e.code is KeyL)", async () => {
    // Regression: the handler used to match e.key, so the physical L key under a
    // Thai layout (which emits e.key "ด", never "l") silently did nothing.
    // Matching e.code makes the shortcut layout-independent.
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.keyDown(container, { key: "ด", code: "KeyL" });
    });

    const flash = screen.getByTestId("player-flash");
    expect(flash).toHaveAttribute("data-flash", "seek-forward");
  });

  it("does NOT flash while the gate is closed (status idle)", async () => {
    // Bootstrap succeeds but no "ok" status → canPlay stays false.
    await renderAndWaitForBootstrap();

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowLeft" });
    });

    expect(screen.queryByTestId("player-flash")).toBeNull();
  });
});

// ===========================================================================
// CP9 — Control bar auto-hide is decoupled from play/pause
// ===========================================================================

describe("CoursePlayer — control bar auto-hide (CP9)", () => {
  it("the bar is visible once the gate opens while paused", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "true",
    );
  });

  it("mouse-leave hides the bar even while paused (decoupled from play state)", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    // Paused + gate open: bar starts visible.
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "true",
    );

    // A mouse (non-touch) leave hides it immediately — proving the bar no longer
    // force-stays-visible while paused.
    await act(async () => {
      fireEvent.pointerLeave(container, { pointerType: "mouse" });
    });

    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "false",
    );
  });

  it("a touch pointerleave does NOT hide the bar (touch uses tap-toggle)", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.pointerLeave(container, { pointerType: "touch" });
    });

    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "true",
    );
  });

  it("the center ▶ play button persists when paused even after the bar hides", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.pointerLeave(container, { pointerType: "mouse" });
    });

    // Bar hidden, but a Play affordance remains (the center button is rendered
    // by CenterControls independently of bar visibility while paused).
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "false",
    );
    expect(screen.getAllByRole("button", { name: /play/i }).length).toBeGreaterThan(0);
  });
});

// ===========================================================================
// CP10 — Cursor-hide tracks the control-bar auto-hide timer
// ===========================================================================

describe("CoursePlayer — cursor-hide tracks the auto-hide timer (CP10)", () => {
  it("hides the cursor when the bar auto-hides, keeps it while the bar is visible", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    // Gate open + paused → bar visible → cursor visible (no cursor-none).
    expect(container.className).not.toContain("cursor-none");

    // A mouse-leave hides the bar (controlsHiddenByTimer) → cursor hides too.
    await act(async () => {
      fireEvent.pointerLeave(container, { pointerType: "mouse" });
    });
    expect(container.className).toContain("cursor-none");
  });
});

// ===========================================================================
// CP11 — Tuned hls.js config (decision D4: stability > bandwidth)
//
// The bootstrap used to do `new Hls({ loader })` with stock defaults. To buy
// stutter immunity it now passes a tuned config: a bigger forward buffer and a
// realistic cold ABR estimate. We assert the SHAPE (tuned keys present + the
// existing loader preserved), not exact tuning numbers, so the values can be
// refined without breaking the test.
// ===========================================================================

describe("CoursePlayer — tuned hls.js config (CP11)", () => {
  it("constructs Hls with the token loader AND a grown forward buffer", async () => {
    await renderAndWaitForBootstrap();

    expect(mockHlsConstructor).toHaveBeenCalledTimes(1);
    const config = mockHlsConstructor.mock.calls[0][0] as Record<string, unknown>;

    // The custom token loader MUST still be wired (protection layer).
    expect(config.loader).toBeDefined();

    // Bigger forward buffer than hls.js's stock 30s default region — the core
    // of "stability > bandwidth".
    expect(typeof config.maxBufferLength).toBe("number");
    expect(config.maxBufferLength as number).toBeGreaterThanOrEqual(30);
    expect(typeof config.maxMaxBufferLength).toBe("number");

    // Realistic cold-start bandwidth estimate so the first segment doesn't ramp
    // ugly from a default guess.
    expect(typeof config.abrEwmaDefaultEstimate).toBe("number");
  });
});

// ===========================================================================
// CP12 — Hls.isSupported() guard (decision D5, option B)
//
// Pre-MMS iPhones / old browsers return false. Instead of a black box the
// player shows an honest message and never tries to attach hls.js.
// ===========================================================================

describe("CoursePlayer — unsupported-browser guard (CP12)", () => {
  it("when Hls.isSupported() is false → honest message, no loadSource", async () => {
    mockHlsIsSupported.mockReturnValue(false);

    await act(async () => {
      render(<CoursePlayer {...VALID_PROPS} />);
    });

    // An honest "update your browser / use desktop" style message appears.
    await waitFor(() => {
      expect(
        screen.getByText(/update|browser|desktop|device|supported/i),
      ).toBeInTheDocument();
    });

    // It must NOT have tried to play through hls.js.
    expect(mockHlsLoadSource).not.toHaveBeenCalled();
    expect(mockHlsAttachMedia).not.toHaveBeenCalled();
  });

  it("when Hls.isSupported() is true → bootstrap proceeds normally", async () => {
    mockHlsIsSupported.mockReturnValue(true);
    await renderAndWaitForBootstrap();
    expect(mockHlsLoadSource).toHaveBeenCalled();
  });
});

// ===========================================================================
// CP13 — Fatal-error recovery ladder (decision D6)
//
// hls.js had no ERROR handler → a fatal error just froze the player. The new
// ladder: non-fatal self-heals (no-op); fatal NETWORK → bounded startLoad()
// retries surfaced through the existing "Reconnecting…" banner; fatal MEDIA →
// recoverMediaError(); anything else fatal (or exhausted retries) → destroy +
// terminal "Video unavailable".
//
// The handler is registered via hls.on(Hls.Events.ERROR, handler) and is
// invoked here through fireHlsEvent (handler receives (eventName, data), the
// same shape the existing MANIFEST_PARSED handler reads as args[1]).
// ===========================================================================

describe("CoursePlayer — fatal-error recovery ladder (CP13)", () => {
  async function bootThenError(data: unknown) {
    await renderAndWaitForBootstrap();
    let fired = false;
    await act(async () => {
      fired = fireHlsEvent("hlsError", data);
    });
    expect(fired).toBe(true); // an ERROR handler must be registered
  }

  it("non-fatal error self-heals: no startLoad, no destroy, no banner", async () => {
    await bootThenError({ type: "networkError", details: "fragLoadError", fatal: false });

    expect(mockHlsStartLoad).not.toHaveBeenCalled();
    expect(mockHlsDestroy).not.toHaveBeenCalled();
    expect(screen.queryByText(/reconnecting/i)).toBeNull();
  });

  it("fatal NETWORK error → startLoad() retry + reconnecting banner", async () => {
    await bootThenError({ type: "networkError", details: "fragLoadError", fatal: true });

    expect(mockHlsStartLoad).toHaveBeenCalled();
    expect(screen.getByText(/reconnecting/i)).toBeInTheDocument();
  });

  it("fatal MEDIA error → recoverMediaError()", async () => {
    await bootThenError({ type: "mediaError", details: "bufferStalledError", fatal: true });

    expect(mockHlsRecoverMediaError).toHaveBeenCalled();
  });

  it("non-network, non-media fatal error → destroy + terminal message", async () => {
    await bootThenError({ type: "otherError", details: "manifestParsingError", fatal: true });

    expect(mockHlsDestroy).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByText(/video unavailable/i)).toBeInTheDocument();
    });
  });

  it("bounded retries: repeated fatal NETWORK errors eventually give up (terminal)", async () => {
    await renderAndWaitForBootstrap();

    // Hammer the ladder with fatal network errors well past any sane retry cap.
    await act(async () => {
      for (let i = 0; i < 8; i++) {
        fireHlsEvent("hlsError", { type: "networkError", details: "fragLoadError", fatal: true });
      }
    });

    // After exhausting the bound it must stop looping and surface a terminal
    // failure rather than retrying forever.
    await waitFor(() => {
      expect(screen.getByText(/video unavailable/i)).toBeInTheDocument();
    });
  });

  it("bounded MEDIA recovery: repeated fatal MEDIA errors eventually give up (terminal)", async () => {
    await renderAndWaitForBootstrap();

    // Hammer the ladder past recover → swapAudioCodec → give-up. Without a
    // terminal step this would loop swapAudioCodec()+recoverMediaError() forever.
    await act(async () => {
      for (let i = 0; i < 6; i++) {
        fireHlsEvent("hlsError", { type: "mediaError", details: "bufferStalledError", fatal: true });
      }
    });

    // The codec-swap rung must have been tried, then the ladder must terminate.
    expect(mockHlsSwapAudioCodec).toHaveBeenCalled();
    expect(mockHlsDestroy).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByText(/video unavailable/i)).toBeInTheDocument();
    });
  });
});

// ===========================================================================
// CP14 — Manual quality uses nextLevel, Auto uses currentLevel (decision D3)
//
// currentLevel = N hard-flushes the buffer (guaranteed stall). nextLevel = N
// switches at the next segment boundary with no flush. So a manual pick must
// write nextLevel and NOT touch currentLevel; Auto must hand control back to
// ABR via currentLevel = -1.
// ===========================================================================

describe("CoursePlayer — quality switch strategy (CP14)", () => {
  async function bootWithLevels() {
    const r = await renderAndWaitForBootstrap();
    // Surface a 2-rendition manifest so the Quality menu appears. Bunny reports
    // the rendition WIDTH in the height field; normalizeHeight snaps 1280→720,
    // 1920→1080.
    await act(async () => {
      fireHlsEvent("hlsManifestParsed", { levels: [{ height: 1280 }, { height: 1920 }] });
    });
    await act(async () => {
      _latestStatusCallback?.("ok");
    });
    return r;
  }

  async function openQualityPanel() {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: /Quality/i }));
    });
  }

  it("picking 720p sets hls.nextLevel and does NOT touch currentLevel", async () => {
    await bootWithLevels();
    await openQualityPanel();

    await act(async () => {
      fireEvent.click(screen.getByRole("menuitemradio", { name: "Set quality to 720p" }));
    });

    // 720p is index 0 in the ascending ladder.
    expect(mockSetNextLevel).toHaveBeenCalledWith(0);
    expect(mockSetCurrentLevel).not.toHaveBeenCalled();
  });

  it("picking Auto hands back to ABR via currentLevel = -1", async () => {
    await bootWithLevels();
    await openQualityPanel();

    await act(async () => {
      fireEvent.click(screen.getByRole("menuitemradio", { name: "Set quality to Auto" }));
    });

    expect(mockSetCurrentLevel).toHaveBeenCalledWith(-1);
  });
});

// ===========================================================================
// CP15 — Bug 1: inert attribute on hidden control bar
//
// pointer-events-none / opacity-0 alone still leave hidden bar controls
// reachable by keyboard and screen readers. Adding `inert` makes the bar
// completely inert to AT when invisible. The fix must NOT apply inert while
// the bar is visible.
// ===========================================================================

describe("CoursePlayer — inert on hidden control bar (CP15)", () => {
  it("control-bar-wrap has NO inert attribute while the bar is visible", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    // Gate open, no pointerLeave — bar must be visible.
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "true",
    );
    // Visible bar must NOT be inert (controls must be reachable).
    expect(screen.getByTestId("control-bar-wrap")).not.toHaveAttribute("inert");
  });

  it("control-bar-wrap gains inert after mouse pointerLeave hides the bar", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.pointerLeave(container, { pointerType: "mouse" });
    });

    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "false",
    );
    // Hidden bar must be inert so AT cannot reach invisible controls.
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute("inert");
  });
});

// ===========================================================================
// CP16 — Bug 2: @container/player frame must carry select-none
//
// Without select-none the user can accidentally highlight DOM text while
// dragging the scrubber or using touch gestures over the player. The fix
// adds select-none to the existing @container/player className string.
// ===========================================================================

describe("CoursePlayer — @container/player frame has select-none (CP16)", () => {
  it("the frame className contains both @container/player and select-none", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    expect(container.className).toContain("@container/player");
    expect(container.className).toContain("select-none");
  });
});

// ===========================================================================
// CP17 — Bug 4: viewport gate routes Settings to popover vs sheet
//
// Before fix: useSheet = isTouch && !fullscreen (any touch → sheet, even iPad
// landscape where the sheet slides half off-screen).
// After fix:  useSheet = isTouch && isNarrow && !fullscreen — wide touch uses
// the anchored popover (role="menu"), narrow touch keeps the sheet (role="dialog").
// ===========================================================================

describe("CoursePlayer — Settings viewport gate: popover vs sheet (CP17)", () => {
  it("touch + WIDE viewport → Settings opens a popover menu, NOT a dialog", async () => {
    // Only (pointer: coarse) matches — no max-width query → wide viewport.
    setupMatchMediaMatching((q) => q.includes("pointer: coarse"));

    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });

    // Wide touch must use the anchored popover, not the bottom sheet.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("touch + NARROW viewport → Settings opens a dialog (bottom sheet)", async () => {
    // Both (pointer: coarse) AND max-width match → narrow touch viewport.
    setupMatchMediaMatching(
      (q) => q.includes("pointer: coarse") || q.includes("max-width"),
    );

    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });

    // Narrow touch must use the BottomSheet (role="dialog").
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

// ===========================================================================
// CP18 — Bug 4 follow-on: open popover must pin the control bar visible
//
// After Bug 4 is fixed (wide touch → popover, no BottomSheet), the existing
// sheetOpen mechanism no longer fires for the popover path, so a pointer-leave
// while the Settings popover is open would hide the bar. The fix pins barVisible
// whenever ANY overlay (sheet OR popover) is open.
// ===========================================================================

describe("CoursePlayer — open Settings popover pins control bar visible (CP18)", () => {
  it("pointerLeave while Settings popover is open keeps the bar visible", async () => {
    // Wide touch — after Bug 4 fix this path uses a popover (not a sheet).
    setupMatchMediaMatching((q) => q.includes("pointer: coarse"));

    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    // Open Settings (popover on wide touch after fix).
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });

    // Mouse leaves the frame while the panel is open.
    await act(async () => {
      fireEvent.pointerLeave(container, { pointerType: "mouse" });
    });

    // The bar must stay visible — an open overlay pins it regardless of timer.
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "true",
    );
  });

  it("control case: no panel open → pointerLeave hides the bar (wide touch)", async () => {
    setupMatchMediaMatching((q) => q.includes("pointer: coarse"));

    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    // No panel open — a mouse leave must hide the bar.
    await act(async () => {
      fireEvent.pointerLeave(container, { pointerType: "mouse" });
    });

    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "false",
    );
  });
});

// ===========================================================================
// CP25 — Bug C1/C2: auto-hide timer force-visible terms.
//
// C1: `scrubbing` was missing from `barVisible`'s force-visible OR-chain. During
// a stationary scrub-hold (finger down, not moving) no container pointermove
// fires, so the 2.5s hide timer can flip `controlsHiddenByTimer` true and yank
// the bar — including the scrubber the user is still dragging.
//
// C2: closing a Settings/Speed/Chapters menu did not re-arm the hide timer. The
// menu portals/overlays mask `barVisible` via the `menuOpen` term while open,
// but the underlying timer keeps running; if it fires while the menu is open
// (invisible, masked) then closing the menu re-evaluates `barVisible` with
// `controlsHiddenByTimer` already true and zero grace, vanishing the bar
// instantly instead of restarting a fresh 2.5s window.
//
// Fake timers are scoped manually inside each test (not a shared
// beforeEach/afterEach) so renderAndWaitForBootstrap's internal `waitFor` — used
// by every other describe block in this file — keeps running under real timers.
// ===========================================================================

describe("CoursePlayer — auto-hide timer bugs (C1/C2)", () => {
  it("C1: bar stays visible through a stationary scrub-hold past the hide delay", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    vi.useFakeTimers();
    try {
      const slider = screen.getByRole("slider", { name: "Seek" });

      // pointerdown bubbles to the container (arms the 2.5s hide timer via
      // handleContainerPointerDown) AND flips `scrubbing` true via ControlBar's
      // onScrubbingChange. No pointerup — the hold stays active, mirroring a
      // finger held still on the scrubber.
      fireEvent.pointerDown(slider, { clientX: 0, pointerId: 1 });

      act(() => {
        vi.advanceTimersByTime(3000);
      });

      // Bug: without `scrubbing` in barVisible's OR-chain, the timer firing
      // during the held drag hides the bar (and the scrubber being dragged).
      expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
        "data-visible",
        "true",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("C2: closing a menu re-arms the hide timer instead of vanishing the bar instantly", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    vi.useFakeTimers();
    try {
      // Arm the hide timer via ordinary pointer activity before the menu opens.
      fireEvent.pointerMove(container, { pointerType: "mouse" });

      // Open Settings — menuOpen now masks barVisible regardless of the timer.
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));

      // Let the underlying hide timer fire while the menu is open (masked —
      // the bar must still read visible here, menuOpen forces it).
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
        "data-visible",
        "true",
      );

      // Close the menu (toggle the gear again) — no further time advance.
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));

      // Bug: controlsHiddenByTimer was already true and nothing re-arms it, so
      // the bar vanishes instantly instead of getting a fresh 2.5s grace window.
      expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
        "data-visible",
        "true",
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

// ===========================================================================
// CP19 — Bug: touch reveal tap must be swallowed
//
// On a touch device, when the control bar is HIDDEN, the user's first tap
// should reveal the bar but must NOT activate the button under their finger.
// The planned fix: set a ref flag on container pointerdown when bar was hidden;
// an onClickCapture on control-bar-wrap stops propagation+prevents default on
// that one click and clears the flag. Net: reveal tap reveals only, a SECOND
// tap acts.
//
// RED state before impl: test 1 fails because today the click IS forwarded to
// the Settings button, so the popover opens (assertion "menu is null" fails).
// Test 2 should already be green (bar visible → click goes through normally).
// ===========================================================================

describe("CoursePlayer — touch reveal tap is swallowed (CP19)", () => {
  it("reveal tap on hidden bar is swallowed — Settings does NOT open", async () => {
    // Wide touch: coarse pointer but no narrow-viewport match → popover path.
    setupMatchMediaMatching((q) => q.includes("pointer: coarse"));

    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const frame = video!.parentElement as HTMLElement;

    // Force bar hidden via mouse-leave.
    await act(async () => {
      fireEvent.pointerLeave(frame, { pointerType: "mouse" });
    });

    // Guard: bar must actually be hidden before we fire the reveal tap.
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "false",
    );

    // Touch reveal tap on the frame — this fires handlePointerActivity →
    // resetHideTimer → setControlsHiddenByTimer(false) → bar becomes visible.
    await act(async () => {
      fireEvent.pointerDown(frame, { pointerType: "touch" });
    });

    // Guard: bar must now be visible after the reveal tap.
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "true",
    );

    // Click the Settings button that is now visible. The planned fix swallows
    // this click (it was part of the reveal gesture). Today (no fix) the click
    // goes through and the menu opens, so this assertion is the RED signal.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });

    // The Settings surface must NOT have opened — the reveal click was swallowed.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("control — no swallow when bar is already visible (Settings opens normally)", async () => {
    // Same wide-touch setup.
    setupMatchMediaMatching((q) => q.includes("pointer: coarse"));

    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    // Bar is visible (no pointerLeave). A normal tap on Settings must work.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });

    // Wide touch → popover (role="menu"). Swallow must NOT apply here.
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });
});

// ===========================================================================
// CP22 — Bug: reveal tap that materializes the center ⏸ under the finger
// must be swallowed too, not just control-bar-wrap buttons.
//
// CenterControls lives on its own z-15 layer, a SIBLING of control-bar-wrap
// (z-20) — so the swallowRevealClickRef guard that CP19 verified for the
// control bar did not cover a reveal-tap that lands on the center button.
// Root cause: the click-capture guard was wired only onto control-bar-wrap.
// The fix reuses the same guard on the CenterControls layer.
//
// RED state before impl: test 1 fails because today the trailing synthetic
// click on the center Pause button is NOT swallowed → video.pause() fires.
// Test 2 (control) should already be green (bar visible → click goes through).
// ===========================================================================

describe("CoursePlayer — touch reveal tap on the center button is swallowed (CP22)", () => {
  it("reveal tap that materializes the center Pause button does not toggle play", async () => {
    // Wide touch: coarse pointer so the touch center-pause-button model applies.
    setupMatchMediaMatching((q) => q.includes("pointer: coarse"));

    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video") as HTMLVideoElement;
    const pauseSpy = vi.spyOn(video, "pause");
    const frame = video.parentElement as HTMLElement;

    // jsdom's HTMLMediaElement never actually flips `.paused` on play()/a
    // dispatched "play" event — togglePlay() branches on the real DOM
    // property, so stub it directly to model an actually-playing video.
    // The "play" event still drives the React isPlaying mirror (aria-label /
    // showPauseButton) via the onPlay listener.
    Object.defineProperty(video, "paused", {
      value: false,
      writable: true,
      configurable: true,
    });

    // Start playing so the center ⏸ button is eligible to render once the bar
    // is visible (showPauseButton = isTouch && isPlaying && controlsVisible).
    await act(async () => {
      video.dispatchEvent(new Event("play"));
    });

    // Force bar hidden via mouse-leave (mirrors CP19).
    await act(async () => {
      fireEvent.pointerLeave(frame, { pointerType: "mouse" });
    });
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "false",
    );

    // Touch reveal tap on the frame: arms the swallow ref + reveals the bar
    // (which also materializes the center Pause button under the finger).
    await act(async () => {
      fireEvent.pointerDown(frame, { pointerType: "touch" });
    });
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "true",
    );

    // The trailing synthetic click on the now-visible center Pause button
    // must be swallowed — it was part of the reveal gesture, not a deliberate
    // tap on the button. Scoped to the center-controls layer: the control bar
    // renders its own "Pause" button too, and both are visible right now.
    const centerLayer = screen.getByTestId("center-controls");
    await act(async () => {
      fireEvent.click(
        within(centerLayer).getByRole("button", { name: "Pause" }),
      );
    });

    expect(pauseSpy).not.toHaveBeenCalled();
  });

  it("control — a click on the center button when the bar is already visible DOES toggle play", async () => {
    setupMatchMediaMatching((q) => q.includes("pointer: coarse"));

    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video") as HTMLVideoElement;
    const pauseSpy = vi.spyOn(video, "pause");

    // See the sibling test above: stub `.paused` directly since jsdom never
    // flips it from the dispatched "play" event.
    Object.defineProperty(video, "paused", {
      value: false,
      writable: true,
      configurable: true,
    });

    await act(async () => {
      video.dispatchEvent(new Event("play"));
    });

    // Bar is visible already (no pointerLeave/hide) — this is a deliberate
    // tap on a steady-state button, not a reveal gesture. Must NOT be swallowed.
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "true",
    );

    const centerLayer = screen.getByTestId("center-controls");
    await act(async () => {
      fireEvent.click(
        within(centerLayer).getByRole("button", { name: "Pause" }),
      );
    });

    expect(pauseSpy).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// CP20 — Bug 4: narrow-viewport breakpoint must be 640px, not 768px
//
// Planned production change: VIEWPORT_NARROW_QUERY changes from
// "(max-width: 768px)" to "(max-width: 640px)". The narrow-viewport store
// calls matchMedia(VIEWPORT_NARROW_QUERY), so after the change the code will
// query the string "(max-width: 640px)".
//
// RED state today: code queries "(max-width: 768px)" which does NOT contain
// "640", so the predicate returns false → viewportNarrow=false → wide touch →
// popover (menu), not dialog → getByRole("dialog") throws → RED.
//
// GREEN after fix: code queries "(max-width: 640px)" → predicate contains
// "640" → true → narrow → bottom sheet → dialog present → GREEN.
// ===========================================================================

describe("CoursePlayer — narrow-viewport breakpoint is 640px (CP20)", () => {
  it("touch device that matches max-width:640 gets the bottom sheet (dialog)", async () => {
    // Simulate a device that is touch AND matches a 640-wide query but NOT a
    // 768-wide query. Only the string "640" in the query causes a match.
    setupMatchMediaMatching(
      (q) => q.includes("pointer: coarse") || q.includes("640"),
    );

    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });

    // Narrow touch (640px breakpoint active) → bottom sheet (role="dialog").
    // This fails today because the current query "(max-width: 768px)" does not
    // contain "640", so isNarrow=false and the popover (menu) opens instead.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

// ===========================================================================
// CP21 — Touch edge-seek burst wiring (course-player ↔ CenterControls)
//
// CenterControls owns the YouTube-style edge gesture; its own unit tests prove
// the phase machine. This section verifies the PARENT wiring:
//   (1) the accumulated burst magnitude flows through seekByWithFlash so the
//       seek-flash number CLIMBS across a tap-train (10 → 20 → 30);
//   (2) an armed burst drives onRevealSuppressChange so the container's
//       reveal-on-pointer-activity does NOT pop the control bar up between taps;
//   (3) a keyboard/ControlBar seek still flashes the plain single-step
//       magnitude (the optional displayTotal arg is only supplied by the burst).
// ===========================================================================

describe("CoursePlayer — touch edge-seek burst wiring (CP21)", () => {
  /** Mock the center-controls layer to a 1000px-wide rect so edge zones resolve
   *  (jsdom rects are zero-width → frac defaults to centre otherwise). */
  function mockEdgeZones() {
    const layer = screen.getByTestId("center-controls");
    vi.spyOn(layer, "getBoundingClientRect").mockReturnValue({
      left: 0, width: 1000, top: 0, right: 1000, bottom: 0, height: 0, x: 0, y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    return layer;
  }

  /** Fire a clean touch tap (pointerdown + pointerup, no movement). */
  function edgeTap(layer: HTMLElement, clientX: number) {
    fireEvent.pointerDown(layer, { pointerType: "touch", clientX, clientY: 0 });
    fireEvent.pointerUp(layer, { pointerType: "touch", clientX, clientY: 0 });
  }

  it("repeated edge taps make the seek-flash magnitude CLIMB (accumulate)", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const layer = mockEdgeZones();

    // Double-tap the right edge → arms the gesture and fires the first seek.
    await act(async () => {
      edgeTap(layer, 900); // tap-1 → pending
      edgeTap(layer, 900); // tap-2 → armed, seek (+10), displayTotal 10
    });
    expect(screen.getByTestId("player-flash")).toHaveAttribute(
      "data-flash",
      "seek-forward",
    );
    expect(screen.getByTestId("player-flash").textContent).toContain("10");

    // Third tap (fired immediately, well within the real-time sustain window) →
    // seek again, total climbs to 20.
    await act(async () => {
      edgeTap(layer, 900);
    });
    expect(screen.getByTestId("player-flash").textContent).toContain("20");

    // Fourth tap → 30. The single-step magnitude (10) is unchanged; only the
    // displayed running total grows.
    await act(async () => {
      edgeTap(layer, 900);
    });
    expect(screen.getByTestId("player-flash").textContent).toContain("30");
  });

  it("an armed edge burst does NOT reveal the control bar (reveal suppressed)", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    // Hide the bar first (mouse-leave) so a reveal would be observable.
    await act(async () => {
      fireEvent.pointerLeave(container, { pointerType: "mouse" });
    });
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "false",
    );

    const layer = mockEdgeZones();

    // Double-tap arms the gesture. tap-1 optimistically toggles the (hidden) bar
    // visible; tap-2 PROMOTE reverts it to the captured pre-gesture state
    // (hidden) — net chrome-neutral.
    await act(async () => {
      edgeTap(layer, 900); // tap-1
      edgeTap(layer, 900); // tap-2 PROMOTE → reverts to hidden
    });
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "false",
    );

    // A third, armed-phase tap seeks again. Its pointerdown would normally
    // reveal the bar (reveal-on-pointer-activity), but the burst suppresses it.
    await act(async () => {
      edgeTap(layer, 900);
    });
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "false",
    );
    // …and the burst really did seek (flash total reached 20).
    expect(screen.getByTestId("player-flash").textContent).toContain("20");
  });

  it("a keyboard seek flashes the plain single-step magnitude (regression guard)", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    // Keyboard callers pass ONE arg → displayTotal undefined → flash shows the
    // single step (10), never an accumulated burst total.
    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowRight" });
    });
    expect(screen.getByTestId("player-flash")).toHaveAttribute(
      "data-flash",
      "seek-forward",
    );
    expect(screen.getByTestId("player-flash").textContent).toContain("10");
  });
});

// ===========================================================================
// CP22 — Desktop seek-flash accumulation (button + keyboard parity with touch)
//
// The touch edge-seek burst (CP21) makes the flash climb 10 / 20 / 30 via its
// own displayTotal. Desktop callers (Back/Forward buttons, keyboard ←/→) pass
// NO displayTotal, so seekByWithFlash accumulates a running total itself while a
// flash is still on screen and the direction is unchanged — same climb, reset on
// a direction flip or once the splash fades. These tests use REAL timers (this
// file's convention): back-to-back fireEvents elapse sub-millisecond, well
// within the 500ms flash window, so the accumulator is still pending between
// presses. The one fade-reset case waits past SEEK_FLASH_DURATION_MS for real.
// ===========================================================================
describe("CoursePlayer — desktop seek-flash accumulation (CP22)", () => {
  /** Open the gate (bootstrap + status ok) and return the video's container. */
  async function renderOpenGate(): Promise<HTMLElement> {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });
    const video = document.querySelector("video");
    return video!.parentElement as HTMLElement;
  }

  function flashText(): string {
    return screen.getByTestId("player-flash").textContent ?? "";
  }

  it("repeated Forward-button clicks make the flash total CLIMB (10 → 20 → 30)", async () => {
    await renderOpenGate();
    const forward = screen.getByRole("button", { name: "Forward 10 seconds" });

    await act(async () => {
      fireEvent.click(forward);
    });
    expect(screen.getByTestId("player-flash")).toHaveAttribute(
      "data-flash",
      "seek-forward",
    );
    expect(flashText()).toContain("10");

    await act(async () => {
      fireEvent.click(forward);
    });
    expect(flashText()).toContain("20");

    await act(async () => {
      fireEvent.click(forward);
    });
    expect(flashText()).toContain("30");
  });

  it("keyboard ←/→ accumulates the same way as the buttons", async () => {
    const container = await renderOpenGate();

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowRight" });
    });
    expect(flashText()).toContain("10");

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowRight" });
    });
    expect(flashText()).toContain("20");

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowRight" });
    });
    expect(flashText()).toContain("30");
  });

  it("buttons and keyboard share ONE running total (button then key keeps climbing)", async () => {
    const container = await renderOpenGate();
    const forward = screen.getByRole("button", { name: "Forward 10 seconds" });

    await act(async () => {
      fireEvent.click(forward); // 10 (button)
    });
    expect(flashText()).toContain("10");

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowRight" }); // 20 (keyboard, same run)
    });
    expect(flashText()).toContain("20");
  });

  it("an opposite-direction press resets the total to a single step in the new direction", async () => {
    const container = await renderOpenGate();
    const forward = screen.getByRole("button", { name: "Forward 10 seconds" });

    await act(async () => {
      fireEvent.click(forward); // 10 forward
      fireEvent.click(forward); // 20 forward
    });
    expect(screen.getByTestId("player-flash")).toHaveAttribute(
      "data-flash",
      "seek-forward",
    );
    expect(flashText()).toContain("20");

    // Flip direction within the same window → restart at one step (10), back.
    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowLeft" });
    });
    expect(screen.getByTestId("player-flash")).toHaveAttribute(
      "data-flash",
      "seek-back",
    );
    expect(flashText()).toContain("10");
  });

  it("the total resets to a single step once the flash fades (>500ms)", async () => {
    const container = await renderOpenGate();
    const forward = screen.getByRole("button", { name: "Forward 10 seconds" });

    await act(async () => {
      fireEvent.click(forward); // 10
      fireEvent.click(forward); // 20
    });
    expect(flashText()).toContain("20");

    // Wait past the flash duration so the clear timer fires and resets the
    // accumulator. The splash disappears.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 550));
    });
    expect(screen.queryByTestId("player-flash")).toBeNull();

    // A fresh press after the fade starts over at a single step, not 30.
    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowRight" });
    });
    expect(flashText()).toContain("10");
  });

  it("does NOT accumulate or flash while the gate is closed (canPlay false)", async () => {
    // Bootstrap succeeds but no "ok" status → canPlay stays false, seekBy is a
    // no-op and the accumulator never advances.
    await renderAndWaitForBootstrap();
    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowRight" });
      fireEvent.keyDown(container, { code: "ArrowRight" });
    });
    expect(screen.queryByTestId("player-flash")).toBeNull();
  });
});

// ===========================================================================
// CP23 — Thumbnail token wiring (D1/D2)
//
// The mint response now carries optional thumbToken/thumbExpires. When present,
// CoursePlayer seeds thumbTokenRef and flips thumbTokenReady, so
// activeThumbnailTokenRef switches from tokenRef to thumbTokenRef and the
// thumbnail hooks are re-invoked with the stable long-lived ref.
// Fail-soft: when the server omits the thumb token, the hooks keep using the
// rotating stream tokenRef (old behavior).
// ===========================================================================

describe("CoursePlayer — thumbnail token wiring (D1/D2)", () => {
  it("seeds thumbTokenRef from the mint thumbToken and resolves thumbnails against it", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            token: "tok_abc",
            expires: 9999999999,
            hlsUrl: "https://cdn.example.com/video.m3u8",
            thumbToken: "thumb_xyz",
            thumbExpires: 1700021600,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    const mockTrack = vi.mocked(useThumbnailTrack);
    mockTrack.mockClear();

    await renderAndWaitForBootstrap();

    // After mint resolves, thumbTokenReady flips true and the hook is re-invoked
    // with the seeded thumb ref. The last call's 3rd arg carries the thumb token.
    await waitFor(() => {
      const lastCall = mockTrack.mock.calls.at(-1);
      expect(
        (lastCall?.[2] as { current: unknown }).current,
      ).toEqual({
        token: "thumb_xyz",
        expires: 1700021600,
      });
    });
  });

  it("fails soft to the rotating stream token when the server omits the thumb token", async () => {
    // Default fetch (mintOkResponse) carries no thumbToken.
    const mockTrack = vi.mocked(useThumbnailTrack);
    mockTrack.mockClear();

    await renderAndWaitForBootstrap();

    const lastCall = mockTrack.mock.calls.at(-1);
    expect(
      (lastCall?.[2] as { current: unknown }).current,
    ).toEqual({
      token: "tok_abc",
      expires: 9999999999,
    });
  });
});

// ===========================================================================
// CP24 — Chapter system integration (Subtask C)
//
// Tests for the chapters prop, currentChapterIndex tracking, chapter nav
// handlers (goToPrevChapter / goToNextChapter / onSeekToChapter), and the
// Shift+Arrow keyboard shortcuts. Uses the same video-element + hls mock
// harness as the rest of this file.
// ===========================================================================

describe("CoursePlayer — chapter system (CP24)", () => {
  // Three chapters across a 120-second video.
  const SAMPLE_CHAPTERS = [
    { start: 0, title: "Introduction" },
    { start: 30, title: "Main Content" },
    { start: 60, title: "Conclusion" },
  ];

  /**
   * Render with the given chapters, open the canPlay gate, mock duration=120,
   * and fire durationchange so state.duration propagates to normalizedChapters.
   */
  async function renderWithChapters(
    chapters: Array<{ start: number; title: string }> = SAMPLE_CHAPTERS,
  ) {
    await act(async () => {
      render(<CoursePlayer {...VALID_PROPS} chapters={chapters} />);
    });
    // Wait for bootstrap (HLS loadSource is the signal).
    await waitFor(() => {
      expect(mockHlsLoadSource).toHaveBeenCalled();
    }, { timeout: 3000 });
    // Open canPlay gate so controls.seek works.
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video")!;

    // Mock video.duration — jsdom returns NaN by default; normalizeChapters
    // returns [] for NaN/0, so we must stub this before firing durationchange.
    Object.defineProperty(video, "duration", {
      get: () => 120,
      configurable: true,
    });
    // Fire durationchange so usePlayerControls mirrors state.duration → 120,
    // which triggers the normalizedChapters useMemo to produce a real array.
    await act(async () => {
      video.dispatchEvent(new Event("durationchange"));
    });

    const container = video.parentElement as HTMLElement;
    return { video, container };
  }

  it("no chapters prop → chapter widget not rendered", async () => {
    await renderAndWaitForBootstrap();
    expect(screen.queryByRole("button", { name: "Chapters" })).toBeNull();
  });

  it("chapters with 2+ entries → chapter widget rendered", async () => {
    await renderWithChapters();
    expect(screen.getByRole("button", { name: "Chapters" })).toBeInTheDocument();
  });

  it("currentChapterIndex updates as timeupdate crosses a chapter boundary", async () => {
    const { video } = await renderWithChapters();

    // Move playhead into chapter 1 (Main Content, start=30).
    video.currentTime = 35;
    await act(async () => {
      video.dispatchEvent(new Event("timeupdate"));
    });

    // The Chapters button text reflects the active chapter title.
    expect(
      screen.getByRole("button", { name: "Chapters" }).textContent,
    ).toContain("Main Content");
  });

  it("Shift+ArrowRight seeks to the next chapter start", async () => {
    const { video, container } = await renderWithChapters();

    // Playhead in chapter 0 (Introduction, start=0).
    video.currentTime = 5;
    await act(async () => {
      video.dispatchEvent(new Event("timeupdate"));
    });

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowRight", shiftKey: true });
    });

    // Should seek to chapter 1 start (30).
    expect(video.currentTime).toBe(30);
  });

  it("Shift+ArrowLeft within 3s of chapter start jumps to previous chapter", async () => {
    const { video, container } = await renderWithChapters();

    // Chapter 1 starts at 30; currentTime=31 is within the 3s threshold.
    video.currentTime = 31;
    await act(async () => {
      video.dispatchEvent(new Event("timeupdate"));
    });

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowLeft", shiftKey: true });
    });

    // Double-back → seek to chapter 0 start (0).
    expect(video.currentTime).toBe(0);
  });

  it("Shift+ArrowLeft more than 3s into chapter restarts the current chapter", async () => {
    const { video, container } = await renderWithChapters();

    // Chapter 1 starts at 30; currentTime=35 is more than 3s in.
    video.currentTime = 35;
    await act(async () => {
      video.dispatchEvent(new Event("timeupdate"));
    });

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowLeft", shiftKey: true });
    });

    // Restart current chapter → seek to 30.
    expect(video.currentTime).toBe(30);
  });

  it("Shift+ArrowRight on the last chapter is a no-op", async () => {
    const { video, container } = await renderWithChapters();

    // Chapter 2 (Conclusion, start=60) is the last chapter.
    video.currentTime = 65;
    await act(async () => {
      video.dispatchEvent(new Event("timeupdate"));
    });

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowRight", shiftKey: true });
    });

    // No seek should occur — currentTime stays at 65.
    expect(video.currentTime).toBe(65);
  });

  it("plain ArrowRight still performs the normal skip, not chapter nav", async () => {
    const { video, container } = await renderWithChapters();

    video.currentTime = 5;
    await act(async () => {
      video.dispatchEvent(new Event("timeupdate"));
    });

    // Plain arrow (no shiftKey) — should skip by skipSeconds (default 10s).
    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowRight", shiftKey: false });
    });

    // 5 + 10 = 15, NOT chapter nav to 30.
    expect(video.currentTime).toBe(15);
  });

  it("plain ArrowLeft still performs the normal skip, not chapter nav", async () => {
    const { video, container } = await renderWithChapters();

    video.currentTime = 50;
    await act(async () => {
      video.dispatchEvent(new Event("timeupdate"));
    });

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowLeft", shiftKey: false });
    });

    // 50 - 10 = 40, NOT chapter start.
    expect(video.currentTime).toBe(40);
  });

  it("Shift+KeyL does NOT trigger chapter nav (only arrow codes do)", async () => {
    const { video, container } = await renderWithChapters();

    video.currentTime = 5;
    await act(async () => {
      video.dispatchEvent(new Event("timeupdate"));
    });

    // Shift+L — the shiftKey guard checks e.code === "ArrowRight", so this
    // falls through to the normal seekByWithFlash path.
    await act(async () => {
      fireEvent.keyDown(container, { code: "KeyL", shiftKey: true });
    });

    // Normal skip (5 + 10 = 15), NOT chapter nav to 30.
    expect(video.currentTime).toBe(15);
  });
});

// ===========================================================================
// A4 — "takenover" terminal dialog (auth-rework, concurrency-cap-of-1)
//
// When the protection controller reports status "takenover" (another device
// claimed the single-playhead lease), the player must:
//   1. show the terminal message + an OK button (unlike the other passive
//      terminal statuses — loggedout/capped/ended have no button),
//   2. clicking OK navigates via router.push("/courses"),
//   3. pause the <video> and tear down the live HLS instance so audio doesn't
//      keep playing behind the dialog,
//   4. NOT log the user out — no cookie/session teardown, just navigation.
// ===========================================================================

describe("CoursePlayer — takenover terminal dialog (A4)", () => {
  it("shows the taken-over message AND a 'Back to course' button (F12 — every terminal has an exit)", async () => {
    await renderAndWaitForBootstrap();

    await act(async () => {
      _latestStatusCallback?.("takenover");
    });

    expect(
      screen.getByText(/taken over on another device/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Back to course" }),
    ).toBeInTheDocument();
  });

  it("F12: other terminal statuses (capped) ALSO render a 'Back to course' button that navigates to /courses", async () => {
    await renderAndWaitForBootstrap();

    const video = document.querySelector("video") as HTMLVideoElement;
    const pauseSpy = vi.spyOn(video, "pause");
    expect(mockHlsDestroy).not.toHaveBeenCalled();

    await act(async () => {
      _latestStatusCallback?.("capped");
    });

    expect(screen.getByText(/watch time/i)).toBeInTheDocument();
    // F12: the video must not keep playing (audio) behind ANY terminal overlay,
    // not just takenover.
    expect(pauseSpy).toHaveBeenCalled();
    expect(mockHlsDestroy).toHaveBeenCalled();
    // F12: the overlay is OPAQUE (bg-background), not the old translucent
    // bg-background/80 — a content leak fix.
    const overlay = screen.getByRole("status");
    expect(overlay.classList.contains("bg-background")).toBe(true);
    expect(overlay.classList.contains("bg-background/80")).toBe(false);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to course" }));
    });

    expect(mockRouterPush).toHaveBeenCalledWith("/courses");
  });

  it("F12: ended STATUS renders a 'Back to course' button that navigates to /courses", async () => {
    await renderAndWaitForBootstrap();

    await act(async () => {
      _latestStatusCallback?.("ended");
    });

    expect(screen.getByText(/access has ended/i)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to course" }));
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/courses");
  });

  it("F12: loggedout STATUS renders a 'Sign in again' button that navigates to /login (NOT backHref)", async () => {
    await renderAndWaitForBootstrap();

    await act(async () => {
      _latestStatusCallback?.("loggedout");
    });

    expect(screen.getByText(/logged out/i)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Sign in again" });
    expect(button).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(button);
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/login");
  });

  it("clicking 'Back to course' navigates to /courses via router.push (backHref default)", async () => {
    await renderAndWaitForBootstrap();

    await act(async () => {
      _latestStatusCallback?.("takenover");
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to course" }));
    });

    expect(mockRouterPush).toHaveBeenCalledWith("/courses");
  });

  it("F12: honors a custom backHref prop instead of the /courses default", async () => {
    await renderAndWaitForBootstrap({
      ...VALID_PROPS,
      backHref: "/courses/some-slug",
    });

    await act(async () => {
      _latestStatusCallback?.("takenover");
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to course" }));
    });

    expect(mockRouterPush).toHaveBeenCalledWith("/courses/some-slug");
  });

  it("pauses the video and tears down the HLS instance on takeover", async () => {
    await renderAndWaitForBootstrap();

    const video = document.querySelector("video") as HTMLVideoElement;
    // jsdom's HTMLMediaElement.play/pause are unimplemented no-ops; spy so we
    // can assert pause() was actually invoked.
    const pauseSpy = vi.spyOn(video, "pause");

    expect(mockHlsDestroy).not.toHaveBeenCalled();

    await act(async () => {
      _latestStatusCallback?.("takenover");
    });

    expect(pauseSpy).toHaveBeenCalled();
    expect(mockHlsDestroy).toHaveBeenCalled();
  });

  it("does NOT call any logout/session-teardown endpoint — only navigation", async () => {
    await renderAndWaitForBootstrap();
    const fetchCallsBefore = (global.fetch as ReturnType<typeof vi.fn>).mock
      .calls.length;

    await act(async () => {
      _latestStatusCallback?.("takenover");
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to course" }));
    });

    // No additional fetch calls (no logout endpoint hit) — session stays valid.
    expect(
      (global.fetch as ReturnType<typeof vi.fn>).mock.calls.length,
    ).toBe(fetchCallsBefore);
    expect(mockRouterPush).toHaveBeenCalledWith("/courses");
  });

  it("F12: clicking the exit button while pseudo-fullscreen exits fullscreen (jsdom has no native Fullscreen API)", async () => {
    await renderAndWaitForBootstrap();

    // Enter pseudo-fullscreen via the control bar's fullscreen toggle.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Enter fullscreen" }));
    });
    expect(document.body.style.overflow).toBe("hidden");

    await act(async () => {
      _latestStatusCallback?.("capped");
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Back to course" }));
    });

    // exit() restores body overflow — an observable proof exitFullscreen ran
    // before the navigation.
    expect(document.body.style.overflow).not.toBe("hidden");
    expect(mockRouterPush).toHaveBeenCalledWith("/courses");
  });
});

// ===========================================================================
// CP-END — End-of-video card (T5)
//
// The DOM `ended` event (fired when the <video> naturally reaches its end) is
// wired to (a) stamp lesson completion via savePosition(..., completed=true)
// and (b) show a distinct end-of-video card that navigates to the next lesson
// — or a course-complete state when there is no next lesson. An endedRef
// guard stops trailing continuous saves from clobbering the reset-to-0 write,
// while mid-playback saves still fire before `ended`.
//
// IRON RULE: this card must be visually/textually distinct from the
// access-ended splash (STATUS_TERMINAL_MESSAGES.ended = "Your access has
// ended", a ProtectionStatus unrelated to this DOM event).
// ===========================================================================

describe("CoursePlayer — end-of-video card (CP-END)", () => {
  it("card appears with a Continue button on `ended` when nextLessonId is set", async () => {
    await renderAndWaitForBootstrap({
      ...VALID_PROPS,
      nextLessonId: "lesson-next-999",
    });

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "duration", { value: 120, configurable: true });

    await act(async () => {
      fireEvent.ended(video);
    });

    const card = screen.getByTestId("lesson-complete-card");
    expect(card).toBeInTheDocument();
    expect(card.textContent).toMatch(/lesson complete/i);
    expect(
      screen.getByRole("button", { name: /continue to next lesson/i }),
    ).toBeInTheDocument();
  });

  it("clicking Continue navigates to the next lesson", async () => {
    await renderAndWaitForBootstrap({
      ...VALID_PROPS,
      nextLessonId: "lesson-next-999",
    });

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "duration", { value: 120, configurable: true });

    await act(async () => {
      fireEvent.ended(video);
    });

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /continue to next lesson/i }),
      );
    });

    expect(mockRouterPush).toHaveBeenCalledWith("/watch/lesson-next-999");
  });

  it("no next lesson → course-complete state with no continue button", async () => {
    await renderAndWaitForBootstrap({ ...VALID_PROPS, nextLessonId: null });

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "duration", { value: 120, configurable: true });

    await act(async () => {
      fireEvent.ended(video);
    });

    const card = screen.getByTestId("lesson-complete-card");
    expect(card.textContent).toMatch(/course complete/i);
    expect(
      screen.queryByRole("button", { name: /continue to next lesson/i }),
    ).toBeNull();
  });

  it("`ended` stamps completion via savePosition(..., completed=true)", async () => {
    await renderAndWaitForBootstrap({
      ...VALID_PROPS,
      nextLessonId: "lesson-next-999",
    });

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "duration", { value: 120, configurable: true });

    await act(async () => {
      fireEvent.ended(video);
    });

    expect(savePosition).toHaveBeenCalledWith(
      "lesson-abc-123",
      expect.anything(),
      expect.anything(),
      true,
    );
  });

  it("endedRef guard: post-ended saves are blocked (trailing pagehide save)", async () => {
    await renderAndWaitForBootstrap({
      ...VALID_PROPS,
      nextLessonId: "lesson-next-999",
    });

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "duration", { value: 120, configurable: true });
    Object.defineProperty(video, "currentTime", {
      value: 50,
      configurable: true,
      writable: true,
    });

    // Clear any accumulated calls from earlier tests in this describe block
    // (savePosition is not auto-cleared between tests) so the count below is
    // scoped to this test's actions.
    vi.mocked(savePosition).mockClear();

    await act(async () => {
      fireEvent.ended(video);
    });

    expect(savePosition).toHaveBeenCalledTimes(1);
    vi.mocked(savePosition).mockClear();

    await act(async () => {
      fireEvent(window, new Event("pagehide"));
    });

    expect(savePosition).not.toHaveBeenCalled();
  });

  it("positive control: mid-play save still fires before `ended` (pagehide)", async () => {
    await renderAndWaitForBootstrap({
      ...VALID_PROPS,
      nextLessonId: "lesson-next-999",
    });

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "duration", { value: 120, configurable: true });
    Object.defineProperty(video, "currentTime", {
      value: 50,
      configurable: true,
      writable: true,
    });

    vi.mocked(savePosition).mockClear();

    await act(async () => {
      fireEvent(window, new Event("pagehide"));
    });

    expect(savePosition).toHaveBeenCalled();
  });

  it("is textually distinct from the access-ended splash", async () => {
    await renderAndWaitForBootstrap({
      ...VALID_PROPS,
      nextLessonId: "lesson-next-999",
    });

    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "duration", { value: 120, configurable: true });

    await act(async () => {
      fireEvent.ended(video);
    });

    expect(screen.queryByText(/your access has ended/i)).toBeNull();
    expect(screen.getByTestId("lesson-complete-card")).toBeInTheDocument();
  });
});

// ===========================================================================
// CP-title — Lesson-title overlay (YouTube-style, top-of-frame, auto-hides
// with the chrome).
//
// Contract:
//   - New optional prop `title?: string`.
//   - Non-empty title → an overlay `data-testid="lesson-title-overlay"`
//     renders containing the title text.
//   - The overlay's `data-visible` attribute mirrors the SAME `barVisible`
//     signal that `data-testid="control-bar-wrap"` already exposes (see CP9).
//   - Omitted/empty title → no overlay element at all.
// ===========================================================================

describe("CoursePlayer — lesson-title overlay (CP-title)", () => {
  it("renders the lesson title when a title prop is given", async () => {
    await renderAndWaitForBootstrap({
      ...VALID_PROPS,
      title: "Intro to Derivatives",
    });

    const overlay = screen.getByTestId("lesson-title-overlay");
    expect(overlay).toBeInTheDocument();
    expect(overlay.textContent).toContain("Intro to Derivatives");
  });

  it("does not render the overlay when no title is given", async () => {
    await renderAndWaitForBootstrap(VALID_PROPS);

    expect(screen.queryByTestId("lesson-title-overlay")).toBeNull();
  });

  it("the title overlay hides with the chrome", async () => {
    await renderAndWaitForBootstrap({
      ...VALID_PROPS,
      title: "Intro to Derivatives",
    });

    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    // Gate open, paused — the chrome (and therefore the title overlay) is
    // visible, mirroring control-bar-wrap's own data-visible="true".
    expect(screen.getByTestId("lesson-title-overlay")).toHaveAttribute(
      "data-visible",
      "true",
    );

    const video = document.querySelector("video")!;
    const container = video.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.pointerLeave(container, { pointerType: "mouse" });
    });

    // The bar hides via the same barVisible signal — the title overlay must
    // hide with it.
    expect(screen.getByTestId("control-bar-wrap")).toHaveAttribute(
      "data-visible",
      "false",
    );
    expect(screen.getByTestId("lesson-title-overlay")).toHaveAttribute(
      "data-visible",
      "false",
    );
  });
});

// ===========================================================================
// H3 — iOS suppresses the graduated-volume keyboard shortcuts (↑/↓); Mute (M)
// keeps working.
//
// iOS Safari silently ignores HTMLMediaElement.volume sets, so nudging
// state.volume and pulsing the "🔊 70%" HUD there would just lie to the user.
// Mute is a real, working toggle on iOS and must be unaffected.
//
// Observable via the VolumeFlash HUD's data-testid ("player-volume-flash"),
// which both changeVolumeWithFlash (↑/↓) and toggleMuteWithFlash (M) pulse.
// ===========================================================================

describe("CoursePlayer — iOS keyboard volume suppression (H3)", () => {
  afterEach(() => {
    vi.mocked(isIOS).mockReturnValue(false);
  });

  it("ArrowUp does NOT show the volume HUD on iOS (graduated volume is a no-op there)", async () => {
    vi.mocked(isIOS).mockReturnValue(true);
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowUp" });
    });

    expect(screen.queryByTestId("player-volume-flash")).toBeNull();
  });

  it("ArrowDown does NOT show the volume HUD on iOS", async () => {
    vi.mocked(isIOS).mockReturnValue(true);
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowDown" });
    });

    expect(screen.queryByTestId("player-volume-flash")).toBeNull();
  });

  it("ArrowUp DOES show the volume HUD on non-iOS (regression guard)", async () => {
    vi.mocked(isIOS).mockReturnValue(false);
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.keyDown(container, { code: "ArrowUp" });
    });

    expect(screen.getByTestId("player-volume-flash")).toBeInTheDocument();
  });

  it("M (mute) still shows the volume HUD on iOS", async () => {
    vi.mocked(isIOS).mockReturnValue(true);
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    const container = video!.parentElement as HTMLElement;

    await act(async () => {
      fireEvent.keyDown(container, { code: "KeyM" });
    });

    expect(screen.getByTestId("player-volume-flash")).toBeInTheDocument();
  });
});

// ===========================================================================
// M4 — safe-area insets in the player
//
// Notched devices (iPhone in landscape) cover fixed top/bottom edges with the
// sensor housing / home indicator. jsdom can't compute env(), so these tests
// assert the CSS source (inline style / className) carries the safe-area
// expressions rather than any computed layout.
// ===========================================================================

describe("CoursePlayer — safe-area insets (M4)", () => {
  // Once pseudo-fullscreen is active, BOTH the standalone X button AND
  // ControlBar's own fullscreen-toggle button read aria-label="Exit
  // fullscreen" (fullscreen.isFullscreen flips both). Disambiguate by
  // excluding whatever lives inside control-bar-wrap.
  function getPseudoFullscreenExitButton(): HTMLElement {
    const wrap = screen.getByTestId("control-bar-wrap");
    const candidates = screen.getAllByRole("button", { name: "Exit fullscreen" });
    const standalone = candidates.find((el) => !wrap.contains(el));
    if (!standalone) throw new Error("pseudo-fullscreen exit button not found");
    return standalone;
  }

  it("the pseudo-fullscreen exit button applies env(safe-area-inset-top/right) via inline style", async () => {
    render(<CoursePlayer {...VALID_PROPS} />);

    fireEvent.click(screen.getByRole("button", { name: "Enter fullscreen" }));

    const exitBtn = getPseudoFullscreenExitButton();
    const style = exitBtn.getAttribute("style") ?? "";
    expect(style).toContain("env(safe-area-inset-top)");
    expect(style).toContain("env(safe-area-inset-right)");
  });

  it("control-bar-wrap gets bottom safe-area padding while in pseudo-fullscreen", async () => {
    render(<CoursePlayer {...VALID_PROPS} />);

    fireEvent.click(screen.getByRole("button", { name: "Enter fullscreen" }));
    // Confirm pseudo-fullscreen actually engaged (exit button present) before
    // asserting on the wrap, so a failure here can't be confused with M4.
    getPseudoFullscreenExitButton();

    expect(screen.getByTestId("control-bar-wrap").className).toContain(
      "safe-area-inset-bottom",
    );
  });

  it("control-bar-wrap has NO safe-area padding while windowed (not fullscreen)", () => {
    render(<CoursePlayer {...VALID_PROPS} />);

    expect(screen.getByTestId("control-bar-wrap").className).not.toContain(
      "safe-area-inset-bottom",
    );
  });
});

// ===========================================================================
// T1 — frame/core split pins
//
// CoursePlayer is split into a stable outer FRAME (owns the fullscreen
// element + useFullscreen) and a keyed inner CORE (per-lesson state, remounts
// on key={lessonId}). These two tests pin the split's structural intent:
// the fullscreen-class-bearing frame element is a stable ancestor of the
// video, and the player still renders its core chrome (video + control bar)
// after the split. The heavier fullscreen-survives-remount regression tests
// belong to a later task (T7) — kept minimal here.
// ===========================================================================

describe("CoursePlayer — frame/core split (T1)", () => {
  it("the video's grandparent (the fullscreen FRAME) wraps the core and carries the windowed sizing class", async () => {
    await renderAndWaitForBootstrap();
    await act(async () => {
      _latestStatusCallback?.("ok");
    });

    const video = document.querySelector("video");
    expect(video).not.toBeNull();

    // video's direct parent is the keyed CORE's own root (it already contains
    // both the video and the control bar). The FRAME — the stable element
    // useFullscreen() actually fullscreens — is one level further up.
    const coreRoot = video!.parentElement as HTMLElement;
    const frame = coreRoot.parentElement as HTMLElement;
    expect(frame).not.toBeNull();
    expect(frame).not.toBe(coreRoot);
    expect(frame.contains(coreRoot)).toBe(true);
    expect(frame.contains(screen.getByTestId("control-bar-wrap"))).toBe(true);
    // Windowed (not fullscreen) sizing class lives on the frame.
    expect(frame.className).toContain("aspect-video");
  });

  it("the FRAME element identity survives a lessonId change while the CORE underneath it remounts", async () => {
    const { rerender } = render(<CoursePlayer {...VALID_PROPS} />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Enter fullscreen" })).toBeInTheDocument();
    });

    const video = document.querySelector("video");
    expect(video).not.toBeNull();
    const coreRoot = video!.parentElement as HTMLElement;
    const frame = coreRoot.parentElement as HTMLElement;
    expect(frame).not.toBeNull();

    rerender(<CoursePlayer {...VALID_PROPS} lessonId="lesson-2" />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Enter fullscreen" })).toBeInTheDocument();
    });

    const newVideo = document.querySelector("video");
    expect(newVideo).not.toBeNull();
    const newCoreRoot = newVideo!.parentElement as HTMLElement;
    const newFrame = newCoreRoot.parentElement as HTMLElement;
    expect(newFrame).not.toBeNull();

    // The FRAME element itself (identity, not just class) is unchanged across
    // the lessonId swap — only the keyed CORE underneath it remounted (a
    // fresh root element, distinct from the pre-swap one).
    expect(newFrame).toBe(frame);
    expect(newCoreRoot).not.toBe(coreRoot);
  });
});

// ===========================================================================
// T7 — 5 mandatory regressions for the in-place lesson-switch refactor.
//
// T1 (above) pins the STRUCTURAL split (frame identity survives, core
// remounts). These five pin the five load-bearing BEHAVIORAL guarantees the
// split + WatchShell (T2) exist to deliver: native fullscreen survives a
// swap, pseudo-fullscreen survives a swap, the outgoing lesson's position is
// committed before the swap completes, the outgoing core's protection
// controller is fully torn down before the new core attaches, and the
// windowed/fullscreen container classes still apply after the nested-div
// split. A regression in any one of these must fail loudly here.
// ===========================================================================

describe("CoursePlayer — in-place lesson switching regressions (T7)", () => {
  // -------------------------------------------------------------------------
  // R1 — key={lessonId} remount does NOT drop NATIVE fullscreen.
  // -------------------------------------------------------------------------
  describe("R1 — native fullscreen survives a lesson swap", () => {
    let savedRequestFullscreen:
      | typeof HTMLElement.prototype.requestFullscreen
      | undefined;
    let savedExitFullscreen: typeof document.exitFullscreen | undefined;
    let currentFsEl: Element | null = null;
    const requestFullscreenMock = vi.fn(() => Promise.resolve());
    const exitFullscreenMock = vi.fn(() => Promise.resolve());

    function enableNativeFullscreen() {
      savedRequestFullscreen = HTMLElement.prototype.requestFullscreen;
      savedExitFullscreen = document.exitFullscreen;
      Object.defineProperty(document, "fullscreenEnabled", {
        configurable: true,
        get: () => true,
      });
      HTMLElement.prototype.requestFullscreen = requestFullscreenMock;
      document.exitFullscreen = exitFullscreenMock;
      currentFsEl = null;
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        get: () => currentFsEl,
      });
    }

    function disableNativeFullscreen() {
      Object.defineProperty(document, "fullscreenEnabled", {
        configurable: true,
        get: () => undefined,
      });
      if (savedRequestFullscreen !== undefined) {
        HTMLElement.prototype.requestFullscreen = savedRequestFullscreen;
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        delete (HTMLElement.prototype as any).requestFullscreen;
      }
      if (savedExitFullscreen !== undefined) {
        document.exitFullscreen = savedExitFullscreen;
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        delete (document as any).exitFullscreen;
      }
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        get: () => null,
      });
      currentFsEl = null;
      requestFullscreenMock.mockClear();
      exitFullscreenMock.mockClear();
    }

    afterEach(() => {
      disableNativeFullscreen();
    });

    it("FRAME node identity + document.fullscreenElement survive the swap; the fullscreenchange listener isn't torn down", async () => {
      enableNativeFullscreen();

      const addEventListenerSpy = vi.spyOn(document, "addEventListener");
      const removeEventListenerSpy = vi.spyOn(document, "removeEventListener");

      const { rerender } = render(<CoursePlayer {...VALID_PROPS} />);
      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: "Enter fullscreen" }),
        ).toBeInTheDocument();
      });

      const video = document.querySelector("video");
      expect(video).not.toBeNull();
      const coreRoot = video!.parentElement as HTMLElement;
      const frame = coreRoot.parentElement as HTMLElement;

      // Enter native fullscreen on the FRAME (mirrors the browser: request →
      // fullscreenElement is set → fullscreenchange fires).
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Enter fullscreen" }));
        currentFsEl = frame;
        document.dispatchEvent(new Event("fullscreenchange"));
      });

      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: "Exit fullscreen" }),
        ).toBeInTheDocument();
      });
      expect(document.fullscreenElement).toBe(frame);

      const fullscreenAddCallsBefore = addEventListenerSpy.mock.calls.filter(
        (c) => c[0] === "fullscreenchange",
      ).length;

      // Swap the lesson — this remounts the keyed CORE only.
      rerender(<CoursePlayer {...VALID_PROPS} lessonId="lesson-2" />);
      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: /fullscreen/i }),
        ).toBeInTheDocument();
      });

      const newVideo = document.querySelector("video");
      expect(newVideo).not.toBeNull();
      const newCoreRoot = newVideo!.parentElement as HTMLElement;
      const newFrame = newCoreRoot.parentElement as HTMLElement;

      // (a) FRAME node identity unchanged; CORE root is a fresh node.
      expect(newFrame).toBe(frame);
      expect(newCoreRoot).not.toBe(coreRoot);

      // (b) Native fullscreen is STILL engaged on that same node — nothing
      // called exitFullscreen across the swap, and document.fullscreenElement
      // is still valid (it points at a node that's still attached, unchanged).
      expect(document.fullscreenElement).toBe(frame);
      expect(exitFullscreenMock).not.toHaveBeenCalled();
      expect(
        screen.getByRole("button", { name: "Exit fullscreen" }),
      ).toBeInTheDocument();

      // (c) useFullscreen's fullscreenchange listener effect did not tear
      // down and re-run across the swap — no extra add/remove calls for that
      // event (its deps — mode/nativeApi/containerRef — never change because
      // the FRAME component itself never unmounts on a lessonId change).
      const fullscreenAddCallsAfter = addEventListenerSpy.mock.calls.filter(
        (c) => c[0] === "fullscreenchange",
      ).length;
      const fullscreenRemoveCalls = removeEventListenerSpy.mock.calls.filter(
        (c) => c[0] === "fullscreenchange",
      ).length;
      expect(fullscreenAddCallsAfter).toBe(fullscreenAddCallsBefore);
      expect(fullscreenRemoveCalls).toBe(0);

      addEventListenerSpy.mockRestore();
      removeEventListenerSpy.mockRestore();
    });
  });

  // -------------------------------------------------------------------------
  // R2 — key={lessonId} remount does NOT drop iOS PSEUDO fullscreen.
  //
  // jsdom has no Fullscreen API by default, so useFullscreen picks "pseudo"
  // mode with zero setup (same as the M4 safe-area-insets tests above).
  // -------------------------------------------------------------------------
  describe("R2 — pseudo (iOS) fullscreen survives a lesson swap", () => {
    it("FRAME identity, body scroll-lock, and the Esc-exit listener all survive the swap", async () => {
      const { rerender } = render(<CoursePlayer {...VALID_PROPS} />);
      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: "Enter fullscreen" }),
        ).toBeInTheDocument();
      });

      const video = document.querySelector("video");
      expect(video).not.toBeNull();
      const coreRoot = video!.parentElement as HTMLElement;
      const frame = coreRoot.parentElement as HTMLElement;

      // Enter pseudo-fullscreen.
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Enter fullscreen" }));
      });
      expect(document.body.style.overflow).toBe("hidden");

      // Swap the lesson — remounts the keyed CORE only. While pseudo-
      // fullscreen is active BOTH the standalone X button and ControlBar's
      // own toggle read aria-label "Exit fullscreen" (see the M4 describe
      // block above), so use getAllByRole here rather than getByRole.
      rerender(<CoursePlayer {...VALID_PROPS} lessonId="lesson-2" />);
      await waitFor(() => {
        expect(
          screen.getAllByRole("button", { name: /fullscreen/i }).length,
        ).toBeGreaterThan(0);
      });

      const newVideo = document.querySelector("video");
      expect(newVideo).not.toBeNull();
      const newCoreRoot = newVideo!.parentElement as HTMLElement;
      const newFrame = newCoreRoot.parentElement as HTMLElement;

      // FRAME node identity survives; CORE root is a fresh node.
      expect(newFrame).toBe(frame);
      expect(newCoreRoot).not.toBe(coreRoot);

      // Scroll-lock survives the swap — pseudo state was never reset.
      expect(document.body.style.overflow).toBe("hidden");

      // The Esc listener added when fullscreen was entered (BEFORE the swap)
      // is still registered and functional — the FRAME (which owns
      // useFullscreen) never unmounted, so the listener was never orphaned.
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      });
      expect(document.body.style.overflow).not.toBe("hidden");
      await waitFor(() => {
        expect(
          screen.getByRole("button", { name: "Enter fullscreen" }),
        ).toBeInTheDocument();
      });
    });
  });

  // -------------------------------------------------------------------------
  // R3 — flushSavePosition fires on the OUTGOING core's unmount, before swap.
  //
  // FORMERLY A KNOWN BUG (now fixed in player-core.tsx): PlayerCore's "flush
  // on unmount" effect (the `useEffect(() => () => { flushSavePositionRef
  // .current(); }, [])` block just after the pagehide/visibilitychange
  // effect) used to read `videoRef.current` directly inside
  // flushSavePosition() at cleanup time. React detaches a DOM ref (sets it to
  // null) during the MUTATION phase of a deletion commit, which completes
  // strictly BEFORE passive effect cleanups (useEffect's `return` functions)
  // are flushed. So by the time that cleanup ran on a key={lessonId}
  // remount, `videoRef.current` was already null and the flush silently
  // no-op'd.
  //
  // The fix: a `lastPositionRef` snapshot is kept in sync on every
  // timeupdate (see handleTimeUpdate), and flushSavePosition now falls back
  // to that snapshot whenever the live video element is unavailable. This
  // test asserts the INTENDED contract now holds: onCommitPosition (and the
  // real savePosition network call) fires for the outgoing lesson on an
  // in-place, same-document swap — not just on pagehide/visibilitychange.
  // -------------------------------------------------------------------------
  describe("R3 — outgoing lesson's position is committed on unmount", () => {
    it("onCommitPosition fires for the OLD lessonId with the video's last-known currentTime", async () => {
      const onCommitPosition = vi.fn();
      const { rerender } = render(
        <CoursePlayer {...VALID_PROPS} onCommitPosition={onCommitPosition} />,
      );
      await waitFor(() => {
        expect(mockHlsLoadSource).toHaveBeenCalled();
      });

      const video = document.querySelector("video");
      expect(video).not.toBeNull();
      video!.currentTime = 42;
      // Drive a timeupdate so PlayerCore's lastPositionRef snapshot picks up
      // the new currentTime — mirrors real playback, where timeupdate fires
      // continuously and is what keeps the fallback snapshot fresh.
      await act(async () => {
        video!.dispatchEvent(new Event("timeupdate"));
      });

      // Swap lessons — unmounts the OLD keyed core (lessonId unchanged prop
      // reference for onCommitPosition, only lessonId differs).
      rerender(
        <CoursePlayer
          {...VALID_PROPS}
          lessonId="lesson-2"
          onCommitPosition={onCommitPosition}
        />,
      );

      // Fired for the OLD lesson id, with the position it was left at — not
      // the new lesson, and not 0.
      expect(onCommitPosition).toHaveBeenCalledWith(VALID_PROPS.lessonId, 42);
    });
  });

  // -------------------------------------------------------------------------
  // R4 — outgoing core's protection controller (heartbeat/renew) fully stops
  // before the new core's controller attaches — no double-heartbeat overlap.
  // -------------------------------------------------------------------------
  describe("R4 — old controller stops before the new one attaches", () => {
    it("controller.stop() fires on unmount, ordered strictly before the new core's controller.attach()", async () => {
      const { rerender } = render(<CoursePlayer {...VALID_PROPS} />);
      await waitFor(() => {
        expect(mockControllerAttach).toHaveBeenCalledTimes(1);
      });

      rerender(<CoursePlayer {...VALID_PROPS} lessonId="lesson-2" />);
      await waitFor(() => {
        expect(mockControllerAttach).toHaveBeenCalledTimes(2);
      });

      // The outgoing core's controller was stopped (heartbeat/renew torn
      // down) — this is the mount effect's cleanup (`controllerInstance?.stop()`).
      expect(mockControllerStop).toHaveBeenCalled();

      // And that stop() happened BEFORE the new core's attach() — so there is
      // never a window where the old controller could still be heartbeating
      // while a new one starts claiming the lease.
      const lastStopOrder =
        mockControllerStop.mock.invocationCallOrder[
          mockControllerStop.mock.invocationCallOrder.length - 1
        ];
      const secondAttachOrder = mockControllerAttach.mock.invocationCallOrder[1];
      expect(lastStopOrder).toBeLessThan(secondAttachOrder);
    });
  });

  // -------------------------------------------------------------------------
  // R5 — windowed vs. fullscreen container classes still apply after the
  // nested-div split (strengthens T1's windowed-only assertion above).
  // -------------------------------------------------------------------------
  describe("R5 — container classes survive the nested-div split", () => {
    it("windowed container carries aspect-video/rounded-xl; pseudo-fullscreen swaps to fixed inset-0", async () => {
      await renderAndWaitForBootstrap();

      const video = document.querySelector("video");
      expect(video).not.toBeNull();
      const coreRoot = video!.parentElement as HTMLElement;
      const frame = coreRoot.parentElement as HTMLElement;

      // Windowed.
      expect(frame.className).toContain("aspect-video");
      expect(frame.className).toContain("rounded-xl");
      expect(frame.className).not.toContain("fixed inset-0");

      // Enter pseudo-fullscreen (jsdom default — no native Fullscreen API).
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Enter fullscreen" }));
      });

      expect(frame.className).toContain("fixed inset-0");
      expect(frame.className).not.toContain("aspect-video");
      expect(frame.className).not.toContain("rounded-xl");
    });
  });
});
