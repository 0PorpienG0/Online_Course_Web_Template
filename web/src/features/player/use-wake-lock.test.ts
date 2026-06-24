// @vitest-environment jsdom
//
// Lane D — useWakeLock hook tests.
//
// Acceptance criteria:
//   WL1 — unavailable API: silent no-op, never throws.
//   WL2 — active=true: requests a "screen" wake lock.
//   WL3 — active true→false: releases the held lock.
//   WL4 — re-acquire after the browser auto-releases on hide, on visibilitychange.
//   WL5 — unmount while active: releases the lock.
//
// jsdom does not implement the Wake Lock API, so we install a mock on
// `navigator.wakeLock` and tear it down per test.

import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useWakeLock } from "./use-wake-lock";

// ---------------------------------------------------------------------------
// Mock sentinel + navigator.wakeLock
// ---------------------------------------------------------------------------

type MockSentinel = {
  release: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
  /** Test helper: simulate the browser firing the auto-release event. */
  _fireRelease: () => void;
};

function makeSentinel(): MockSentinel {
  const releaseListeners: Array<() => void> = [];
  return {
    release: vi.fn(() => Promise.resolve()),
    addEventListener: vi.fn((_type: string, l: () => void) => {
      releaseListeners.push(l);
    }),
    _fireRelease: () => releaseListeners.forEach((l) => l()),
  };
}

let requestMock: ReturnType<typeof vi.fn>;
let sentinels: MockSentinel[];

function installWakeLock() {
  sentinels = [];
  requestMock = vi.fn(() => {
    const s = makeSentinel();
    sentinels.push(s);
    return Promise.resolve(s);
  });
  Object.defineProperty(navigator, "wakeLock", {
    value: { request: requestMock },
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  // Remove the mock so the unsupported-path test sees a clean navigator.
  if ("wakeLock" in navigator) {
    delete (navigator as { wakeLock?: unknown }).wakeLock;
  }
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("useWakeLock", () => {
  it("WL1 — is a silent no-op when the Wake Lock API is unavailable", () => {
    expect(() => {
      renderHook(() => useWakeLock(true));
    }).not.toThrow();
  });

  it("WL2 — requests a screen wake lock when active", async () => {
    installWakeLock();
    await act(async () => {
      renderHook(() => useWakeLock(true));
    });
    expect(requestMock).toHaveBeenCalledWith("screen");
    expect(sentinels).toHaveLength(1);
  });

  it("WL3 — releases the lock when active goes false", async () => {
    installWakeLock();
    let rerender!: (props: { a: boolean }) => void;
    await act(async () => {
      ({ rerender } = renderHook<void, { a: boolean }>(
        ({ a }) => useWakeLock(a),
        { initialProps: { a: true } },
      ));
    });
    expect(sentinels).toHaveLength(1);

    await act(async () => {
      rerender({ a: false });
    });
    expect(sentinels[0].release).toHaveBeenCalled();
  });

  it("WL4 — re-acquires after the browser auto-releases, on visibilitychange", async () => {
    installWakeLock();
    await act(async () => {
      renderHook(() => useWakeLock(true));
    });
    expect(sentinels).toHaveLength(1);

    // Simulate the browser auto-releasing the lock when the document is hidden.
    act(() => {
      sentinels[0]._fireRelease();
    });

    // Page visible again while still active → a fresh lock is requested.
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(sentinels).toHaveLength(2);
  });

  it("WL5 — releases on unmount while active", async () => {
    installWakeLock();
    let unmount!: () => void;
    await act(async () => {
      ({ unmount } = renderHook(() => useWakeLock(true)));
    });
    expect(sentinels).toHaveLength(1);

    await act(async () => {
      unmount();
    });
    expect(sentinels[0].release).toHaveBeenCalled();
  });
});
