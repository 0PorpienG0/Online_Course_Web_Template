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
// WebKit-prefixed fullscreen typing.
//
// iPadOS 13–16.3 (and old desktop Safari) expose the ELEMENT Fullscreen API
// only under the `webkit` prefix: `webkitRequestFullscreen` on elements,
// `webkitExitFullscreen` / `webkitFullscreenElement` / `webkitFullscreenEnabled`
// on document, and the `webkitfullscreenchange` event. These are absent from the
// standard DOM lib types, so we declare a minimal local surface and cast at the
// boundary — keeping the non-standard knowledge contained to this file (no `any`,
// no global augmentation).
//
// IMPORTANT: this is the element-level API. iPhone exposes ONLY
// `HTMLVideoElement.prototype.webkitEnterFullscreen` (video-only), which would
// strip the watermark overlay — we deliberately never detect that, so iPhone
// stays in pseudo mode.

/** Which native API variant won detection. Internal — not part of the contract. */
type NativeApi = "standard" | "webkit";

type WebkitElement = HTMLElement & {
  webkitRequestFullscreen?: () => void;
};

type WebkitDocument = Document & {
  webkitExitFullscreen?: () => void;
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
};

// ---------------------------------------------------------------------------
// Feature detection — SSR-safe (returns null when document is absent).
//
// Precedence: standard API first (modern iPad 16.4+ and everything else), then
// the webkit element API (older iPad), else null → pseudo. Returns which native
// API variant to use, or null when there is no element-level fullscreen at all.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// M3 — fail-soft orientation lock. Many mobile browsers reject or simply
// don't implement screen.orientation.lock()/unlock(); a rejection must never
// surface as an uncaught promise or block the fullscreen transition itself.
// Guarded with `typeof screen !== "undefined"` for SSR/jsdom safety, matching
// this file's existing `typeof document === "undefined"` guard style.
//
// `lock()` was dropped from the standard DOM lib types (removed from most
// browsers' shipped surface, though Android WebView/Chrome still expose it in
// a fullscreen context) — declare a minimal local surface and cast at the
// boundary, mirroring this file's WebkitElement/WebkitDocument pattern above.
// ---------------------------------------------------------------------------

type OrientationLockType =
  | "any"
  | "natural"
  | "landscape"
  | "portrait"
  | "portrait-primary"
  | "portrait-secondary"
  | "landscape-primary"
  | "landscape-secondary";

type ScreenOrientationWithLock = ScreenOrientation & {
  lock?: (orientation: OrientationLockType) => Promise<void>;
};

function tryLockLandscape(): void {
  if (typeof screen === "undefined" || !screen.orientation) return;
  (screen.orientation as ScreenOrientationWithLock).lock?.("landscape").catch(() => {
    // Fail soft — unsupported or rejected (e.g. not in fullscreen yet).
  });
}

function tryUnlockOrientation(): void {
  if (typeof screen === "undefined" || !screen.orientation) return;
  try {
    screen.orientation.unlock?.();
  } catch {
    // Fail soft.
  }
}

function detectNativeApi(): NativeApi | null {
  if (typeof document === "undefined" || typeof HTMLElement === "undefined") {
    return null;
  }
  if (
    document.fullscreenEnabled &&
    typeof HTMLElement.prototype.requestFullscreen === "function"
  ) {
    return "standard";
  }
  const doc = document as WebkitDocument;
  if (
    doc.webkitFullscreenEnabled &&
    typeof (HTMLElement.prototype as WebkitElement).webkitRequestFullscreen ===
      "function"
  ) {
    return "webkit";
  }
  return null;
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
  // Which native API variant won detection ("standard" | "webkit"); null in
  // pseudo mode. Determined once at mount via a lazy initializer; never changes.
  // detectNativeApi() is SSR-safe (returns null when document is absent), so the
  // server renders pseudo and the client computes the real value on its first
  // render. `mode` is not reflected in the initial markup (fullscreen is off at
  // mount), so there is no hydration mismatch — and we avoid a setState-in-effect
  // cascading render. Drives which request/exit methods and change-event the
  // native branches use; not exposed (consumers only care native-vs-pseudo).
  // `mode` is fully derived from it — single detection call, single source of truth.
  const [nativeApi] = useState<NativeApi | null>(detectNativeApi);
  const mode: FullscreenMode = nativeApi === null ? "pseudo" : "native";
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Store prior body overflow so pseudo-mode can restore it precisely.
  const savedBodyOverflow = useRef<string>("");

  // ---------------------------------------------------------------------------
  // Native mode: listen for fullscreenchange and mirror document.fullscreenElement.
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (mode !== "native" || nativeApi === null) return;

    const eventName =
      nativeApi === "webkit" ? "webkitfullscreenchange" : "fullscreenchange";

    function handleFullscreenChange() {
      const container = containerRef.current;
      // Exact-match: isFullscreen means OUR container is the fullscreen element,
      // not just "something on the page is fullscreen". This is what every
      // consumer wants (button icon, pseudo-layout swap) and avoids reporting
      // true when an unrelated element goes fullscreen.
      const fsEl =
        document.fullscreenElement ??
        (document as WebkitDocument).webkitFullscreenElement ??
        null;
      setIsFullscreen(fsEl === container);
    }

    document.addEventListener(eventName, handleFullscreenChange);
    return () => {
      document.removeEventListener(eventName, handleFullscreenChange);
    };
  }, [mode, nativeApi, containerRef]);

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
      if (nativeApi === "webkit") {
        const doc = document as WebkitDocument;
        if (doc.webkitFullscreenElement) {
          // webkitExitFullscreen is synchronous (returns void, never rejects).
          doc.webkitExitFullscreen?.();
          tryUnlockOrientation();
        }
      } else if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {
          // Swallow rejection (e.g. not in fullscreen). State will sync via
          // the fullscreenchange event anyway.
        });
        tryUnlockOrientation();
      }
    } else {
      // Pseudo mode.
      setIsFullscreen(false);
      document.body.style.overflow = savedBodyOverflow.current;
      removeEscListener();
      tryUnlockOrientation();
    }
  }, [mode, nativeApi, removeEscListener]);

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

      if (nativeApi === "webkit") {
        const doc = document as WebkitDocument;
        if (doc.webkitFullscreenElement) {
          // Currently fullscreen → exit (synchronous, returns void).
          doc.webkitExitFullscreen?.();
          tryUnlockOrientation();
        } else {
          // Not fullscreen → enter (synchronous, returns void).
          (container as WebkitElement).webkitRequestFullscreen?.();
          tryLockLandscape();
        }
      } else if (document.fullscreenElement) {
        // Currently fullscreen → exit.
        document.exitFullscreen().catch(() => {
          // Swallow — fullscreenchange will update state.
        });
        tryUnlockOrientation();
      } else {
        // Not fullscreen → enter. Lock only after the browser confirms
        // fullscreen actually engaged (orientation lock commonly requires it).
        container.requestFullscreen().then(() => {
          tryLockLandscape();
        }).catch(() => {
          // Swallow rejection (e.g. user denied, or not allowed).
        });
      }
    } else {
      // Pseudo mode.
      if (isFullscreen) {
        // Exit. exitRef.current() already removes the Esc listener (shared
        // remover) and unlocks orientation, so no separate teardown is
        // needed here.
        exitRef.current();
      } else {
        // Enter.
        savedBodyOverflow.current = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        setIsFullscreen(true);
        tryLockLandscape();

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
  }, [mode, nativeApi, isFullscreen, containerRef]);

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
