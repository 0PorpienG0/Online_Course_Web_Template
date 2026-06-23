"use client";

// Lane D — useFullscreen: fullscreen hook that never strips the watermark overlay.
//
// Background: native-fullscreening the <video> element directly causes the
// browser's native player UI to take over. The DOM watermark overlay, which
// lives OUTSIDE the video element, disappears — defeating forensic traceability
// (decision D-UI-4 + D1).
//
// Solution: always fullscreen the CONTAINER div (which holds both <video> and
// the overlay), not the <video> element itself.
//
// Platform fallback: the Element Fullscreen API is absent on iPhone Safari
// (iOS < 16.4). On those platforms we fall back to a CSS pseudo-fullscreen:
// the consumer applies `position:fixed; inset:0` when
// `mode === "pseudo" && isFullscreen`. The hook owns:
//   - isFullscreen state
//   - body scroll-lock (overflow:hidden + restore)
//   - Esc key listener for exit
//   - cleanup on unmount
//
// The CSS layout is intentionally NOT managed here — the consumer applies it
// so the hook stays pure logic and is easier to test.
//
// Public contract (do NOT change — other agents code against this):
//
//   export type FullscreenMode = "native" | "pseudo";
//   export interface UseFullscreenResult {
//     isFullscreen: boolean;
//     mode: FullscreenMode;
//     toggle(): void;
//     exit(): void;
//   }
//   export function useFullscreen(
//     containerRef: React.RefObject<HTMLElement | null>,
//   ): UseFullscreenResult;

import { useCallback, useEffect, useRef, useState } from "react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Which fullscreen strategy this environment uses (decided once, at mount). */
export type FullscreenMode = "native" | "pseudo";

export interface UseFullscreenResult {
  /** Whether the player is currently in fullscreen (either native or pseudo). */
  isFullscreen: boolean;
  /**
   * Which strategy was detected at mount time.
   * "native" — Element Fullscreen API available; container is fullscreened.
   * "pseudo" — No API (e.g. iPhone Safari); consumer applies position:fixed.
   */
  mode: FullscreenMode;
  /** Enter fullscreen if not active; exit if active. */
  toggle(): void;
  /** Exit fullscreen unconditionally (no-op if not active). */
  exit(): void;
}

// ---------------------------------------------------------------------------
// Feature detection — called inside an effect so it is SSR-safe.
// ---------------------------------------------------------------------------

function detectMode(): FullscreenMode {
  if (
    typeof document !== "undefined" &&
    document.fullscreenEnabled &&
    typeof HTMLElement !== "undefined" &&
    typeof HTMLElement.prototype.requestFullscreen === "function"
  ) {
    return "native";
  }
  return "pseudo";
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Fullscreen hook that always fullscreens the CONTAINER (not the video),
 * ensuring the DOM watermark overlay is never stripped.
 *
 * On platforms without the Fullscreen API (e.g. iPhone Safari) it falls back
 * to a pseudo-fullscreen: `isFullscreen` becomes true and the consumer is
 * expected to apply `position:fixed; inset:0` to the container.
 */
export function useFullscreen(
  containerRef: React.RefObject<HTMLElement | null>,
): UseFullscreenResult {
  // Determined once at mount; never changes. Computed via a lazy initializer:
  // detectMode() is SSR-safe (returns "pseudo" when document is absent), so the
  // server renders "pseudo" and the client computes the real value on its first
  // render. `mode` is not reflected in the initial markup (fullscreen is off at
  // mount), so there is no hydration mismatch — and we avoid a setState-in-effect
  // cascading render.
  const [mode] = useState<FullscreenMode>(detectMode);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Store prior body overflow so pseudo-mode can restore it precisely.
  const savedBodyOverflow = useRef<string>("");

  // ---------------------------------------------------------------------------
  // Native mode: listen for fullscreenchange and mirror document.fullscreenElement.
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (mode !== "native") return;

    function handleFullscreenChange() {
      const container = containerRef.current;
      setIsFullscreen(
        // Some browsers set fullscreenElement to any element; we accept any
        // truthy value (matches spec: "fullscreenElement is set" means we are
        // in fullscreen on this page). We could compare to the container but
        // that would break if the consumer replaces the ref element.
        document.fullscreenElement === container || !!document.fullscreenElement,
      );
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, [mode, containerRef]);

  // ---------------------------------------------------------------------------
  // Pseudo mode: scroll-lock and Esc listener cleanup on unmount.
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (mode !== "pseudo") return;

    // Cleanup: if still in pseudo-fullscreen when unmounting, restore overflow
    // and remove any active Esc listener. We track state via a ref-based flag
    // so the cleanup closure captures it correctly.
    return () => {
      // If isFullscreen, restore overflow. We rely on the live ref value held
      // in savedBodyOverflow (refs survive re-renders and closure captures).
      document.body.style.overflow = savedBodyOverflow.current;
    };
  }, [mode]);

  // We need to track whether the Esc listener is currently active so we can
  // remove exactly that listener (same function reference). Declared before
  // exit() so the shared remover below can reference it.
  const escListenerRef = useRef<((e: KeyboardEvent) => void) | null>(null);

  // Remove the active pseudo-mode Esc listener, if any. Idempotent. Shared by
  // exit() and toggle()'s exit branch so both teardown paths stay symmetric —
  // otherwise exit() (the pseudo-fullscreen X button's handler) would orphan
  // the listener on every cycle.
  const removeEscListener = useCallback(() => {
    if (escListenerRef.current !== null) {
      document.removeEventListener("keydown", escListenerRef.current);
      escListenerRef.current = null;
    }
  }, []);

  // ---------------------------------------------------------------------------
  // exit — shared implementation for both modes.
  // ---------------------------------------------------------------------------

  const exit = useCallback(() => {
    if (mode === "native") {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {
          // Swallow rejection (e.g. not in fullscreen). State will sync via
          // the fullscreenchange event anyway.
        });
      }
    } else {
      // Pseudo mode.
      setIsFullscreen(false);
      document.body.style.overflow = savedBodyOverflow.current;
      removeEscListener();
    }
  }, [mode, removeEscListener]);

  // ---------------------------------------------------------------------------
  // Pseudo mode: Esc key listener — added on enter, removed on exit/unmount.
  // We manage this imperatively inside toggle/exit because adding it via
  // useEffect on isFullscreen would add an extra async render cycle.
  // ---------------------------------------------------------------------------

  // Stable ref to avoid stale closure in the listener.
  const exitRef = useRef(exit);
  useEffect(() => {
    exitRef.current = exit;
  }, [exit]);

  // ---------------------------------------------------------------------------
  // toggle
  // ---------------------------------------------------------------------------

  const toggle = useCallback(() => {
    if (mode === "native") {
      const container = containerRef.current;
      if (!container) return;

      if (document.fullscreenElement) {
        // Currently fullscreen → exit.
        document.exitFullscreen().catch(() => {
          // Swallow — fullscreenchange will update state.
        });
      } else {
        // Not fullscreen → enter.
        container.requestFullscreen().catch(() => {
          // Swallow rejection (e.g. user denied, or not allowed).
        });
      }
    } else {
      // Pseudo mode.
      if (isFullscreen) {
        // Exit. exitRef.current() already removes the Esc listener (shared
        // remover), so no separate teardown is needed here.
        exitRef.current();
      } else {
        // Enter.
        savedBodyOverflow.current = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        setIsFullscreen(true);

        // Add Esc listener.
        const listener = (e: KeyboardEvent) => {
          if (e.key === "Escape") {
            exitRef.current();
          }
        };
        escListenerRef.current = listener;
        document.addEventListener("keydown", listener);
      }
    }
  }, [mode, isFullscreen, containerRef]);

  // ---------------------------------------------------------------------------
  // Unmount cleanup for pseudo mode: restore overflow + remove Esc listener.
  // The effect above handles overflow; here we handle the Esc listener.
  // ---------------------------------------------------------------------------

  useEffect(() => {
    return () => {
      if (escListenerRef.current !== null) {
        document.removeEventListener("keydown", escListenerRef.current);
        escListenerRef.current = null;
      }
    };
  }, []);

  // ---------------------------------------------------------------------------
  // Return
  // ---------------------------------------------------------------------------

  return { isFullscreen, mode, toggle, exit };
}
