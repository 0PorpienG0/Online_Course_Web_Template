"use client";

// Lane D — useWakeLock: hold a Screen Wake Lock while the player is active.
//
// Background: long lectures play with little pointer activity, so the OS would
// otherwise dim/sleep the display mid-video. The Screen Wake Lock API keeps it
// awake. We hold the lock whenever `active` (the player is playing) and release
// it on pause / unmount — matching YouTube/Netflix behaviour.
//
// The critical gotcha: the browser AUTO-RELEASES the lock whenever the document
// becomes hidden (tab switch, phone lock). It does NOT come back on its own. So
// the lock silently dies after the first tab-switch unless we re-acquire it on
// `visibilitychange` when the page is visible again and still active.
//
// Graceful degradation: the API is absent on iOS Safari and rejected on
// non-secure contexts. Every path is wrapped so an unsupported environment is a
// silent no-op, never a throw.
//
// Public contract:
//   export function useWakeLock(active: boolean): void;

import { useEffect, useRef } from "react";

// ---------------------------------------------------------------------------
// Minimal structural types — the DOM lib does not always include Wake Lock.
// ---------------------------------------------------------------------------

interface WakeLockSentinelLike {
  release(): Promise<void>;
  addEventListener(type: "release", listener: () => void): void;
}

interface WakeLockLike {
  request(type: "screen"): Promise<WakeLockSentinelLike>;
}

function getWakeLock(): WakeLockLike | null {
  if (typeof navigator === "undefined") return null;
  const wl = (navigator as Navigator & { wakeLock?: WakeLockLike }).wakeLock;
  return wl ?? null;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Hold a screen wake lock while `active` is true. No-op where the API is
 * unavailable. Re-acquires after the document was hidden (the browser releases
 * the lock automatically on hide).
 */
export function useWakeLock(active: boolean): void {
  // Live mirror so the visibilitychange listener reads the latest `active`
  // without re-binding the effect on every change. Assigned in an effect (not
  // during render) per the codebase's ref-write rule.
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  });

  // The currently-held sentinel, or null when not held. Shared across effect
  // runs so a re-acquire can tell whether one is already in flight.
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    const wakeLock = getWakeLock();
    if (!wakeLock) return; // Unsupported — silent no-op.

    // Guards an acquire that resolves after this effect run was torn down.
    let cancelled = false;

    async function acquire() {
      if (sentinelRef.current) return; // Already held.
      try {
        const sentinel = await wakeLock!.request("screen");
        if (cancelled) {
          // Torn down while awaiting — release immediately, keep ref null.
          sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        // The browser auto-releases on hide; clear our ref so the
        // visibilitychange handler can re-acquire a fresh lock.
        sentinel.addEventListener("release", () => {
          sentinelRef.current = null;
        });
      } catch {
        // Rejected (permissions, document not visible, etc.) — leave unheld.
      }
    }

    function release() {
      const sentinel = sentinelRef.current;
      sentinelRef.current = null;
      if (sentinel) sentinel.release().catch(() => {});
    }

    if (active) {
      acquire();
    } else {
      release();
    }

    // Re-acquire when the page becomes visible again while still active.
    function handleVisibility() {
      if (document.visibilityState === "visible" && activeRef.current) {
        acquire();
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      release();
    };
  }, [active]);
}
