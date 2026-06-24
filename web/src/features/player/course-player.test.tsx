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
} from "@testing-library/react";
import React from "react";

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

vi.mock("@/features/video-protect/token-ref", () => ({
  createTokenRef: vi.fn(() => ({ current: null })),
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

vi.mock("hls.js", () => {
  // Must use a real function (not arrow) so `new MockHls(...)` works.
  function MockHls() {
    return {
      loadSource: mockHlsLoadSource,
      attachMedia: mockHlsAttachMedia,
      destroy: mockHlsDestroy,
      on: mockHlsOn,
      currentLevel: -1,
      levels: [],
    };
  }
  // Event-name constants read by CoursePlayer (hls.on(Hls.Events.*)).
  MockHls.Events = {
    MANIFEST_PARSED: "hlsManifestParsed",
    LEVEL_SWITCHED: "hlsLevelSwitched",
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

// ---------------------------------------------------------------------------
// Import the component AFTER mocks are declared (hoisted by vitest).
// ---------------------------------------------------------------------------
import { CoursePlayer } from "./course-player";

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
  mockControllerBeatNow.mockClear();
  mockControllerAccessCheck.mockClear();
  mockControllerStop.mockClear();
  mockControllerAttach.mockClear();
  mockControllerAttach.mockReturnValue(vi.fn());
  mockHlsLoadSource.mockClear();
  mockHlsAttachMedia.mockClear();
  mockHlsDestroy.mockClear();
  mockHlsOn.mockClear();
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
  props = VALID_PROPS,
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
  it("500 → shows 'Video unavailable' message", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(500, { ok: false, reason: "misconfigured" })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByText(/video unavailable/i)).toBeInTheDocument();
    });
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

  it("401 → shows 'logged out' message", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(401, { ok: false })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByText(/logged out/i)).toBeInTheDocument();
    });
  });

  it("403 capped → shows 'watch time' message", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(403, { ok: false, reason: "capped" })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByText(/watch time/i)).toBeInTheDocument();
    });
  });

  it("403 expired → shows 'expired' message", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(403, { ok: false, reason: "expired" })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByText(/expired/i)).toBeInTheDocument();
    });
  });

  it("403 none → shows 'No access' message", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(mintFailResponse(403, { ok: false, reason: "none" })),
    );

    await renderAndWaitForBootstrap(VALID_PROPS, false);

    await waitFor(() => {
      expect(screen.getByText(/no access/i)).toBeInTheDocument();
    });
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

  it("capped → shows terminal message", async () => {
    await renderAndWaitForBootstrap();

    await act(async () => {
      _latestStatusCallback?.("capped");
    });

    expect(screen.getByText(/watch time/i)).toBeInTheDocument();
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
