// @vitest-environment jsdom
//
// Lane D — useFullscreen hook tests.
//
// Strategy: test-first acceptance criteria for the public contract.
//   FS1 — mode detection: "pseudo" when no Fullscreen API, "native" when present.
//   FS2 — pseudo mode: toggle enter sets isFullscreen=true, locks body scroll.
//   FS3 — pseudo mode: exit (direct and Esc key) restores body overflow.
//   FS4 — pseudo mode: unmount while active restores body overflow.
//   FS5 — native mode: toggle calls requestFullscreen; fullscreenchange → isFullscreen.
//   FS6 — native mode: toggle again calls exitFullscreen.
//   FS7 — native mode: exit() calls exitFullscreen when fullscreenElement is set.
//
// jsdom caveat: does NOT implement the Fullscreen API by default, which is
// exactly what we need to test pseudo mode without any extra work. Native mode
// tests mock the relevant globals and restore them in afterEach.

import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useRef } from "react";
import { useFullscreen } from "./use-fullscreen";
import type { FullscreenMode } from "./use-fullscreen";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Render the hook with a real container element attached to the document body.
 * The container ref is populated before the hook mounts so mode detection sees
 * a non-null element.
 */
function renderWithContainer() {
  const container = document.createElement("div");
  document.body.appendChild(container);

  const { result, unmount } = renderHook(() => {
    const ref = useRef<HTMLElement | null>(container);
    return useFullscreen(ref);
  });

  return {
    result,
    unmount: () => {
      unmount();
      container.remove();
    },
    container,
  };
}

// ---------------------------------------------------------------------------
// Native-mode mock helpers — set up and tear down per test group.
// ---------------------------------------------------------------------------

let _savedRequestFullscreen: typeof HTMLElement.prototype.requestFullscreen | undefined;
let _savedExitFullscreen: typeof document.exitFullscreen | undefined;
let _currentFullscreenElement: Element | null = null;
const _requestFullscreenMock = vi.fn(() => {
  return Promise.resolve();
});
const _exitFullscreenMock = vi.fn(() => {
  return Promise.resolve();
});

function enableNativeMocks() {
  // Save originals.
  _savedRequestFullscreen = HTMLElement.prototype.requestFullscreen;
  _savedExitFullscreen = document.exitFullscreen;

  // Mock fullscreenEnabled.
  Object.defineProperty(document, "fullscreenEnabled", {
    configurable: true,
    get: () => true,
  });

  // Mock requestFullscreen on the prototype.
  HTMLElement.prototype.requestFullscreen = _requestFullscreenMock;

  // Mock exitFullscreen on document.
  document.exitFullscreen = _exitFullscreenMock;

  // Mock fullscreenElement as a getter.
  _currentFullscreenElement = null;
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => _currentFullscreenElement,
  });
}

function setFullscreenElement(el: Element | null) {
  _currentFullscreenElement = el;
}

// ---------------------------------------------------------------------------
// M3 — screen.orientation.lock/unlock mocks (fail-soft orientation lock).
//
// jsdom does not implement the Screen Orientation API, so `screen.orientation`
// is undefined by default — exactly what the fail-soft guard is for. Tests
// that care install a mock via mockScreenOrientation() and restore the
// original descriptor afterwards via restoreScreenOrientation().
// ---------------------------------------------------------------------------

const _originalScreenDescriptor = Object.getOwnPropertyDescriptor(window, "screen");
let _orientationLockMock: ReturnType<typeof vi.fn>;
let _orientationUnlockMock: ReturnType<typeof vi.fn>;

function mockScreenOrientation(
  lockImpl: () => Promise<void> = () => Promise.resolve(undefined),
) {
  _orientationLockMock = vi.fn(lockImpl);
  _orientationUnlockMock = vi.fn();
  Object.defineProperty(window, "screen", {
    value: { orientation: { lock: _orientationLockMock, unlock: _orientationUnlockMock } },
    configurable: true,
  });
}

function restoreScreenOrientation() {
  if (_originalScreenDescriptor) {
    Object.defineProperty(window, "screen", _originalScreenDescriptor);
  } else {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).screen;
  }
}

function disableNativeMocks() {
  // Restore fullscreenEnabled to jsdom default (undefined/false).
  Object.defineProperty(document, "fullscreenEnabled", {
    configurable: true,
    get: () => undefined,
  });

  // Restore requestFullscreen.
  if (_savedRequestFullscreen !== undefined) {
    HTMLElement.prototype.requestFullscreen = _savedRequestFullscreen;
  } else {
    // jsdom never had it — delete our addition.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (HTMLElement.prototype as any).requestFullscreen;
  }

  // Restore exitFullscreen.
  if (_savedExitFullscreen !== undefined) {
    document.exitFullscreen = _savedExitFullscreen;
  } else {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (document as any).exitFullscreen;
  }

  // Restore fullscreenElement.
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => null,
  });

  _currentFullscreenElement = null;
  _requestFullscreenMock.mockClear();
  _exitFullscreenMock.mockClear();
}

// ===========================================================================
// FS1 — Mode detection
// ===========================================================================

describe("useFullscreen — mode detection (FS1)", () => {
  afterEach(() => {
    disableNativeMocks();
  });

  it("mode is 'pseudo' when no Fullscreen API present (jsdom default)", () => {
    const { result, unmount } = renderWithContainer();
    expect(result.current.mode).toBe<FullscreenMode>("pseudo");
    unmount();
  });

  it("mode is 'native' when document.fullscreenEnabled and requestFullscreen are present", () => {
    enableNativeMocks();
    const { result, unmount } = renderWithContainer();
    expect(result.current.mode).toBe<FullscreenMode>("native");
    unmount();
  });

  it("mode is 'pseudo' when fullscreenEnabled is true but requestFullscreen is absent", () => {
    Object.defineProperty(document, "fullscreenEnabled", {
      configurable: true,
      get: () => true,
    });
    // Do NOT add requestFullscreen to the prototype.
    const { result, unmount } = renderWithContainer();
    expect(result.current.mode).toBe<FullscreenMode>("pseudo");
    unmount();
    // Restore.
    Object.defineProperty(document, "fullscreenEnabled", {
      configurable: true,
      get: () => undefined,
    });
  });
});

// ===========================================================================
// FS2 — Pseudo mode: toggle enter
// ===========================================================================

describe("useFullscreen — pseudo mode toggle enter (FS2)", () => {
  it("toggle() sets isFullscreen = true", () => {
    const { result, unmount } = renderWithContainer();
    expect(result.current.mode).toBe("pseudo");

    act(() => {
      result.current.toggle();
    });

    expect(result.current.isFullscreen).toBe(true);
    // Clean up.
    act(() => {
      result.current.exit();
    });
    unmount();
  });

  it("toggle() sets document.body.style.overflow to 'hidden'", () => {
    const { result, unmount } = renderWithContainer();

    act(() => {
      result.current.toggle();
    });

    expect(document.body.style.overflow).toBe("hidden");
    // Clean up.
    act(() => {
      result.current.exit();
    });
    unmount();
  });

  it("toggle() when already fullscreen (isFullscreen=true) calls exit()", () => {
    const { result, unmount } = renderWithContainer();

    act(() => {
      result.current.toggle();
    });
    expect(result.current.isFullscreen).toBe(true);

    act(() => {
      result.current.toggle(); // Second toggle should exit.
    });
    expect(result.current.isFullscreen).toBe(false);
    unmount();
  });

  it("M3: calls screen.orientation.lock('landscape') on enter", () => {
    mockScreenOrientation();
    const { result, unmount } = renderWithContainer();

    act(() => {
      result.current.toggle();
    });

    expect(_orientationLockMock).toHaveBeenCalledWith("landscape");

    act(() => {
      result.current.exit();
    });
    unmount();
    restoreScreenOrientation();
  });

  it("M3: fail-soft — toggle() does not throw when lock() rejects", async () => {
    mockScreenOrientation(() => Promise.reject(new Error("denied")));
    const { result, unmount } = renderWithContainer();

    await act(async () => {
      result.current.toggle();
      // Drain the rejected lock() promise's microtask.
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.isFullscreen).toBe(true);

    await act(async () => {
      result.current.exit();
    });
    unmount();
    restoreScreenOrientation();
  });
});

// ===========================================================================
// FS3 — Pseudo mode: exit and Esc key
// ===========================================================================

describe("useFullscreen — pseudo mode exit (FS3)", () => {
  it("exit() sets isFullscreen = false", () => {
    const { result, unmount } = renderWithContainer();

    act(() => {
      result.current.toggle();
    });
    expect(result.current.isFullscreen).toBe(true);

    act(() => {
      result.current.exit();
    });
    expect(result.current.isFullscreen).toBe(false);
    unmount();
  });

  it("M3: calls screen.orientation.unlock() on exit()", () => {
    mockScreenOrientation();
    const { result, unmount } = renderWithContainer();

    act(() => {
      result.current.toggle();
    });
    act(() => {
      result.current.exit();
    });

    expect(_orientationUnlockMock).toHaveBeenCalledTimes(1);
    unmount();
    restoreScreenOrientation();
  });

  it("exit() restores prior body overflow (pre-set to 'auto')", () => {
    const { result, unmount } = renderWithContainer();
    document.body.style.overflow = "auto";

    act(() => {
      result.current.toggle();
    });
    expect(document.body.style.overflow).toBe("hidden");

    act(() => {
      result.current.exit();
    });
    expect(document.body.style.overflow).toBe("auto");
    document.body.style.overflow = "";
    unmount();
  });

  it("Escape keydown while pseudo-fullscreen triggers exit()", () => {
    const { result, unmount } = renderWithContainer();

    act(() => {
      result.current.toggle();
    });
    expect(result.current.isFullscreen).toBe(true);

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });

    expect(result.current.isFullscreen).toBe(false);
    unmount();
  });

  it("Escape keydown when not in fullscreen does not change state", () => {
    const { result, unmount } = renderWithContainer();
    expect(result.current.isFullscreen).toBe(false);

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });

    expect(result.current.isFullscreen).toBe(false);
    unmount();
  });

  it("Escape keydown restores prior body overflow (pre-set to 'scroll')", () => {
    const { result, unmount } = renderWithContainer();
    document.body.style.overflow = "scroll";

    act(() => {
      result.current.toggle();
    });

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });

    expect(document.body.style.overflow).toBe("scroll");
    document.body.style.overflow = "";
    unmount();
  });
});

// ===========================================================================
// FS4 — Pseudo mode: unmount cleanup
// ===========================================================================

describe("useFullscreen — pseudo mode unmount cleanup (FS4)", () => {
  it("unmount while pseudo-fullscreen active restores body overflow", () => {
    const { result, unmount } = renderWithContainer();
    document.body.style.overflow = "auto";

    act(() => {
      result.current.toggle();
    });
    expect(document.body.style.overflow).toBe("hidden");

    // Unmount without calling exit().
    act(() => {
      unmount();
    });

    expect(document.body.style.overflow).toBe("auto");
    document.body.style.overflow = "";
  });

  it("unmount while pseudo-fullscreen removes Escape keydown listener", () => {
    const { result, unmount } = renderWithContainer();

    act(() => {
      result.current.toggle();
    });

    act(() => {
      unmount();
    });

    // After unmount: Escape should be a no-op (no state to update, no throw).
    // We can only verify this doesn't throw / doesn't restore overflow again.
    document.body.style.overflow = "should-stay";
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    // If the listener was still active it would try to set overflow back.
    // We just verify no throw occurred — the overflow value wasn't reset by the hook.
    document.body.style.overflow = "";
  });
});

// ===========================================================================
// FS5 — Native mode: toggle and fullscreenchange
// ===========================================================================

describe("useFullscreen — native mode toggle and fullscreenchange (FS5)", () => {
  afterEach(() => {
    disableNativeMocks();
  });

  it("toggle() calls container.requestFullscreen when not fullscreen", async () => {
    enableNativeMocks();
    const { result, unmount, container } = renderWithContainer();
    expect(result.current.mode).toBe("native");

    await act(async () => {
      result.current.toggle();
    });

    expect(_requestFullscreenMock).toHaveBeenCalledTimes(1);
    // Verify requestFullscreen was called as a method on the container element.
    // The mock is on HTMLElement.prototype, so `this` inside the call is the
    // container. We verify indirectly: the mock was called exactly once and the
    // container is an HTMLElement with requestFullscreen = the mock.
    expect(container.requestFullscreen).toBe(_requestFullscreenMock);
    unmount();
  });

  it("M3: calls screen.orientation.lock('landscape') after requestFullscreen resolves", async () => {
    mockScreenOrientation();
    enableNativeMocks();
    const { result, unmount } = renderWithContainer();

    await act(async () => {
      result.current.toggle();
    });

    expect(_orientationLockMock).toHaveBeenCalledWith("landscape");
    unmount();
    restoreScreenOrientation();
  });

  it("M3: fail-soft — toggle() does not throw when lock() rejects (native)", async () => {
    mockScreenOrientation(() => Promise.reject(new Error("denied")));
    enableNativeMocks();
    const { result, unmount } = renderWithContainer();

    await act(async () => {
      result.current.toggle();
    });

    expect(_requestFullscreenMock).toHaveBeenCalledTimes(1);
    unmount();
    restoreScreenOrientation();
  });

  it("isFullscreen becomes true after fullscreenElement set + fullscreenchange dispatched", async () => {
    enableNativeMocks();
    const { result, unmount, container } = renderWithContainer();

    await act(async () => {
      result.current.toggle();
      setFullscreenElement(container);
      document.dispatchEvent(new Event("fullscreenchange"));
    });

    expect(result.current.isFullscreen).toBe(true);
    unmount();
  });

  it("isFullscreen becomes false after fullscreenElement cleared + fullscreenchange dispatched", async () => {
    enableNativeMocks();
    const { result, unmount, container } = renderWithContainer();

    // Enter fullscreen.
    await act(async () => {
      result.current.toggle();
      setFullscreenElement(container);
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(result.current.isFullscreen).toBe(true);

    // Exit fullscreen.
    await act(async () => {
      setFullscreenElement(null);
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(result.current.isFullscreen).toBe(false);
    unmount();
  });
});

// ===========================================================================
// FS6 — Native mode: second toggle calls exitFullscreen
// ===========================================================================

describe("useFullscreen — native mode second toggle (FS6)", () => {
  afterEach(() => {
    disableNativeMocks();
  });

  it("toggle() when fullscreen calls document.exitFullscreen", async () => {
    enableNativeMocks();
    const { result, unmount, container } = renderWithContainer();

    // Put it in fullscreen state.
    await act(async () => {
      setFullscreenElement(container);
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(result.current.isFullscreen).toBe(true);

    // Toggle again — should exit.
    await act(async () => {
      result.current.toggle();
    });

    expect(_exitFullscreenMock).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("M3: calls screen.orientation.unlock() when toggle() exits native fullscreen", async () => {
    mockScreenOrientation();
    enableNativeMocks();
    const { result, unmount, container } = renderWithContainer();

    await act(async () => {
      setFullscreenElement(container);
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(result.current.isFullscreen).toBe(true);

    await act(async () => {
      result.current.toggle();
    });

    expect(_orientationUnlockMock).toHaveBeenCalledTimes(1);
    unmount();
    restoreScreenOrientation();
  });
});

// ===========================================================================
// FS7 — Native mode: exit()
// ===========================================================================

describe("useFullscreen — native mode exit() (FS7)", () => {
  afterEach(() => {
    disableNativeMocks();
  });

  it("exit() calls document.exitFullscreen when fullscreenElement is present", async () => {
    enableNativeMocks();
    const { result, unmount, container } = renderWithContainer();

    // Set fullscreen state.
    await act(async () => {
      setFullscreenElement(container);
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(result.current.isFullscreen).toBe(true);

    await act(async () => {
      result.current.exit();
    });

    expect(_exitFullscreenMock).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("M3: calls screen.orientation.unlock() when exiting native fullscreen", async () => {
    mockScreenOrientation();
    enableNativeMocks();
    const { result, unmount, container } = renderWithContainer();

    await act(async () => {
      setFullscreenElement(container);
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(result.current.isFullscreen).toBe(true);

    await act(async () => {
      result.current.exit();
    });

    expect(_orientationUnlockMock).toHaveBeenCalledTimes(1);
    unmount();
    restoreScreenOrientation();
  });

  it("M3: fail-soft — exit() does not throw when unlock() throws", async () => {
    mockScreenOrientation();
    _orientationUnlockMock.mockImplementation(() => {
      throw new Error("not supported");
    });
    enableNativeMocks();
    const { result, unmount, container } = renderWithContainer();

    await act(async () => {
      setFullscreenElement(container);
      document.dispatchEvent(new Event("fullscreenchange"));
    });

    await act(async () => {
      result.current.exit();
    });

    expect(_exitFullscreenMock).toHaveBeenCalledTimes(1);
    unmount();
    restoreScreenOrientation();
  });

  it("exit() does NOT call document.exitFullscreen when no fullscreenElement", async () => {
    enableNativeMocks();
    const { result, unmount } = renderWithContainer();
    expect(result.current.isFullscreen).toBe(false);

    await act(async () => {
      result.current.exit();
    });

    expect(_exitFullscreenMock).not.toHaveBeenCalled();
    unmount();
  });
});

// ===========================================================================
// WebKit-prefixed native mode (older iPad: iPadOS 13–16.3).
//
// jsdom has no fullscreen API of any kind, so — exactly as with the standard
// native mocks — we install webkit-prefixed globals and tear them down per
// group. `any` casts are used because these props are not in the DOM lib types
// (the hook itself declares a typed local surface; tests stay terse).
// ===========================================================================

/* eslint-disable @typescript-eslint/no-explicit-any */

let _webkitFullscreenElement: Element | null = null;
const _webkitRequestMock = vi.fn();
const _webkitExitMock = vi.fn();

function enableWebkitMocks() {
  // Standard API stays absent (jsdom default) so the webkit branch wins.
  Object.defineProperty(document, "webkitFullscreenEnabled", {
    configurable: true,
    get: () => true,
  });
  (HTMLElement.prototype as any).webkitRequestFullscreen = _webkitRequestMock;
  (document as any).webkitExitFullscreen = _webkitExitMock;
  _webkitFullscreenElement = null;
  Object.defineProperty(document, "webkitFullscreenElement", {
    configurable: true,
    get: () => _webkitFullscreenElement,
  });
}

function setWebkitFullscreenElement(el: Element | null) {
  _webkitFullscreenElement = el;
}

function disableWebkitMocks() {
  Object.defineProperty(document, "webkitFullscreenEnabled", {
    configurable: true,
    get: () => undefined,
  });
  delete (HTMLElement.prototype as any).webkitRequestFullscreen;
  delete (document as any).webkitExitFullscreen;
  Object.defineProperty(document, "webkitFullscreenElement", {
    configurable: true,
    get: () => null,
  });
  _webkitFullscreenElement = null;
  _webkitRequestMock.mockClear();
  _webkitExitMock.mockClear();
}

// ===========================================================================
// FS8 — WebKit detection
// ===========================================================================

describe("useFullscreen — webkit detection (FS8)", () => {
  afterEach(() => {
    disableWebkitMocks();
  });

  it("mode is 'native' when only the webkit element API is present", () => {
    enableWebkitMocks();
    const { result, unmount } = renderWithContainer();
    expect(result.current.mode).toBe<FullscreenMode>("native");
    unmount();
  });
});

// ===========================================================================
// FS9 — Precedence: standard API wins when both are present
// ===========================================================================

describe("useFullscreen — detection precedence (FS9)", () => {
  afterEach(() => {
    disableNativeMocks();
    disableWebkitMocks();
  });

  it("uses the standard API (not webkit) when both are present", async () => {
    enableNativeMocks();
    enableWebkitMocks();
    const { result, unmount } = renderWithContainer();
    expect(result.current.mode).toBe("native");

    await act(async () => {
      result.current.toggle();
    });

    // Standard requestFullscreen is called; webkit one is not.
    expect(_requestFullscreenMock).toHaveBeenCalledTimes(1);
    expect(_webkitRequestMock).not.toHaveBeenCalled();
    unmount();
  });
});

// ===========================================================================
// FS10 — iPhone safety: video-only webkitEnterFullscreen must NOT count.
//
// This is the regression guard for the watermark guarantee. iPhone exposes only
// HTMLVideoElement.prototype.webkitEnterFullscreen (fullscreens the bare <video>,
// stripping the overlay). The hook must stay in pseudo mode there.
// ===========================================================================

describe("useFullscreen — iPhone safety (FS10)", () => {
  afterEach(() => {
    // Clean up the video-only stub.
    delete (HTMLVideoElement.prototype as any).webkitEnterFullscreen;
  });

  it("mode is 'pseudo' when only video-only webkitEnterFullscreen exists", () => {
    // Present the iPhone API surface: video-only fullscreen, NO element API.
    (HTMLVideoElement.prototype as any).webkitEnterFullscreen = vi.fn();
    // Ensure the element-level webkit API is absent.
    expect(
      (HTMLElement.prototype as any).webkitRequestFullscreen,
    ).toBeUndefined();

    const { result, unmount } = renderWithContainer();
    expect(result.current.mode).toBe<FullscreenMode>("pseudo");
    unmount();
  });
});

// ===========================================================================
// FS11 — WebKit native mode: toggle / change / exit
// ===========================================================================

describe("useFullscreen — webkit toggle, change, exit (FS11)", () => {
  afterEach(() => {
    disableWebkitMocks();
  });

  it("toggle() calls webkitRequestFullscreen when not fullscreen", async () => {
    enableWebkitMocks();
    const { result, unmount } = renderWithContainer();
    expect(result.current.mode).toBe("native");

    await act(async () => {
      result.current.toggle();
    });

    expect(_webkitRequestMock).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("webkitfullscreenchange + webkitFullscreenElement === container flips isFullscreen", async () => {
    enableWebkitMocks();
    const { result, unmount, container } = renderWithContainer();

    await act(async () => {
      result.current.toggle();
      setWebkitFullscreenElement(container);
      document.dispatchEvent(new Event("webkitfullscreenchange"));
    });

    expect(result.current.isFullscreen).toBe(true);
    unmount();
  });

  it("toggle() and exit() call webkitExitFullscreen when fullscreen", async () => {
    enableWebkitMocks();
    const { result, unmount, container } = renderWithContainer();

    await act(async () => {
      setWebkitFullscreenElement(container);
      document.dispatchEvent(new Event("webkitfullscreenchange"));
    });
    expect(result.current.isFullscreen).toBe(true);

    await act(async () => {
      result.current.toggle();
    });
    expect(_webkitExitMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      result.current.exit();
    });
    expect(_webkitExitMock).toHaveBeenCalledTimes(2);
    unmount();
  });
});

/* eslint-enable @typescript-eslint/no-explicit-any */

// ===========================================================================
// FS12 — Tightened isFullscreen: an unrelated fullscreen element stays false
// ===========================================================================

describe("useFullscreen — exact-match isFullscreen (FS12)", () => {
  afterEach(() => {
    disableNativeMocks();
  });

  it("isFullscreen stays false when a DIFFERENT element is fullscreen", async () => {
    enableNativeMocks();
    const { result, unmount } = renderWithContainer();

    // Some other element on the page goes fullscreen — not our container.
    const other = document.createElement("div");
    document.body.appendChild(other);

    await act(async () => {
      setFullscreenElement(other);
      document.dispatchEvent(new Event("fullscreenchange"));
    });

    expect(result.current.isFullscreen).toBe(false);
    other.remove();
    unmount();
  });
});
