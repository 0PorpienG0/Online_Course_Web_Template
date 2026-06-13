// C4 (CC-5) — Headless protection controller.
//
// Player-agnostic: no React, no DOM globals at module scope. Owns the token
// ref, runs the event+interval beat scheduler, makes heartbeat fetch calls,
// and exposes ProtectionStatus + the current token ref for the loader to read.
//
// Beat scheduling (Decision 4):
//   Re-mint is event-driven + interval — not interval-alone — so a
//   pause/hidden-tab longer than the TTL doesn't 403-stall on resume.
//   - onPlay()    → immediate beat + (re)start interval
//   - onVisible() → immediate beat + (re)start interval
//   - interval    → fire every BEAT_SECONDS while playing
//
// Heartbeat outcomes (Decision 3):
//   HTTP 401            → status "loggedout", stop beating
//   HTTP 403 none/expired→ status "ended",    stop beating (access gone, not transient)
//   {ok:false,"capped"} → status "capped",    stop beating
//   {ok:true,token,...} → overwrite ref, status "ok"
//   network/fetch error → status "reconnecting" + exponential-backoff retry
//
// A 403 is terminal: the enrollment is gone or expired and retrying will never
// recover it. Treating it as a network error (the pre-fix behaviour) left the
// client in a perpetual "reconnecting" loop hammering the server forever.
//
// Testability:
//   All timing (setTimeout/setInterval), fetch, and now() are injectable via
//   ControllerDeps. Vitest fake timers own the clock; a mock fetch owns the
//   network. No real I/O in tests.

import { BEAT_SECONDS } from "./constants";
import { type TokenRef, type TokenValue } from "./token-ref";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ProtectionStatus =
  | "idle"
  | "ok"
  | "reconnecting"
  | "capped"
  | "ended"
  | "loggedout";

/**
 * Minimal fetch signature used by the controller. Narrower than the full
 * `typeof fetch` overload set so that `vi.fn()` mocks satisfy it in tests.
 */
export type FetchFn = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface ControllerDeps {
  lessonId: string;
  tokenRef: TokenRef;
  /** Default: global `fetch`. */
  fetchImpl?: FetchFn;
  /** Default: `() => Date.now()`. */
  now?: () => number;
  onStatusChange?: (s: ProtectionStatus) => void;
}

export interface ProtectionController {
  getStatus(): ProtectionStatus;
  /** Begin the periodic heartbeat interval. */
  start(): void;
  /** Stop the interval and cancel any pending retry. */
  stop(): void;
  /** Fire an immediate heartbeat (used by onPlay / onVisible). */
  beatNow(): Promise<void>;
  /** Fire an immediate beat and (re)start the interval. */
  onPlay(): void;
  /** Fire an immediate beat and (re)start the interval. */
  onVisible(): void;
  /**
   * Attach to a live HTMLMediaElement: wires `play` and
   * `document.visibilitychange` → visible events to onPlay / onVisible.
   * Returns a detach function.
   */
  attach(media: HTMLMediaElement): () => void;
}

// ---------------------------------------------------------------------------
// Internal constants
// ---------------------------------------------------------------------------

const HEARTBEAT_URL = "/api/video-protect/heartbeat";
const BEAT_MS = BEAT_SECONDS * 1000;

// Exponential backoff for network errors: 5s, 10s, 20s, 40s … capped at 60s.
const BACKOFF_INITIAL_MS = 5_000;
const BACKOFF_MAX_MS = 60_000;

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createProtectionController(
  deps: ControllerDeps,
): ProtectionController {
  const {
    lessonId,
    tokenRef,
    fetchImpl = fetch,
    now = () => Date.now(),
    onStatusChange,
  } = deps;

  let status: ProtectionStatus = "idle";
  let intervalId: ReturnType<typeof setInterval> | null = null;
  let retryTimeoutId: ReturnType<typeof setTimeout> | null = null;
  let retryBackoffMs = BACKOFF_INITIAL_MS;
  // Track in-flight beat to avoid overlapping concurrent beats.
  let beating = false;
  // True once stop() (or a terminal outcome) has fired. Guards against an
  // in-flight beat that errors *after* stop() re-arming a zombie retry loop.
  let stopped = false;

  function setStatus(next: ProtectionStatus): void {
    if (status === next) return;
    status = next;
    onStatusChange?.(next);
  }

  function clearInterval_(): void {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  function clearRetry(): void {
    if (retryTimeoutId !== null) {
      clearTimeout(retryTimeoutId);
      retryTimeoutId = null;
    }
  }

  function startInterval(): void {
    // (Re)starting revives a stopped controller (e.g. replay after capped/ended).
    stopped = false;
    clearInterval_();
    intervalId = setInterval(() => {
      beatNow().catch(() => {
        // beatNow handles its own error → reconnecting + retry;
        // this catch is a safety net so the interval never throws.
      });
    }, BEAT_MS);
  }

  async function beatNow(): Promise<void> {
    // Don't beat after stop()/a terminal outcome, and don't overlap concurrent
    // beats (e.g., onPlay fires while the interval is mid-flight).
    if (stopped || beating) return;
    beating = true;

    try {
      let response: Response;
      try {
        response = await fetchImpl(HEARTBEAT_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lessonId }),
        });
      } catch {
        // Network / fetch error → reconnecting + schedule retry.
        handleNetworkError();
        return;
      }

      if (response.status === 401) {
        // Session revoked — stop everything and surface "logged out".
        stopped = true;
        clearInterval_();
        clearRetry();
        setStatus("loggedout");
        return;
      }

      if (response.status === 403) {
        // Enrollment gone or expired ("none"/"expired"). Terminal — retrying
        // can't recover access, so stop beating instead of looping forever.
        stopped = true;
        clearInterval_();
        clearRetry();
        setStatus("ended");
        return;
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        // Malformed response is treated the same as a network error.
        handleNetworkError();
        return;
      }

      // Reset backoff on any successful round-trip (even a capped/401 reply is
      // a proper response — only network errors need backoff).
      retryBackoffMs = BACKOFF_INITIAL_MS;

      if (isOkResponse(body)) {
        // Successful re-mint — overwrite the ref so the loader picks it up.
        const newValue: TokenValue = {
          token: body.token,
          expires: body.expires,
        };
        tokenRef.current = newValue;
        setStatus("ok");
        return;
      }

      if (isCappedResponse(body)) {
        stopped = true;
        clearInterval_();
        clearRetry();
        setStatus("capped");
        return;
      }

      // Unknown response shape — treat as a network error.
      handleNetworkError();
    } finally {
      beating = false;
    }
  }

  function handleNetworkError(): void {
    setStatus("reconnecting");
    // Don't re-arm a retry once stopped. (The old guard checked
    // `status === "reconnecting"`, which setStatus above had just made true,
    // so it always passed — letting an in-flight beat that errored after
    // stop() resurrect the retry loop.)
    if (!stopped) {
      scheduleRetry();
    }
  }

  function scheduleRetry(): void {
    clearRetry();
    const delay = retryBackoffMs;
    retryTimeoutId = setTimeout(() => {
      retryTimeoutId = null;
      beatNow().catch(() => {
        // beatNow sets status to reconnecting and schedules the next retry
        // internally via handleNetworkError; this catch is a safety net.
      });
    }, delay);
    // Double backoff for the next failure, capped at BACKOFF_MAX_MS.
    retryBackoffMs = Math.min(retryBackoffMs * 2, BACKOFF_MAX_MS);
  }

  // -------------------------------------------------------------------------
  // Public interface
  // -------------------------------------------------------------------------

  const controller: ProtectionController = {
    getStatus(): ProtectionStatus {
      return status;
    },

    start(): void {
      startInterval();
    },

    stop(): void {
      stopped = true;
      clearInterval_();
      clearRetry();
    },

    beatNow,

    onPlay(): void {
      // Revive before the immediate beat so beatNow() isn't skipped by the
      // stopped guard (e.g. replay after a prior terminal outcome).
      stopped = false;
      beatNow().catch(() => {});
      startInterval();
    },

    onVisible(): void {
      stopped = false;
      beatNow().catch(() => {});
      startInterval();
    },

    attach(media: HTMLMediaElement): () => void {
      const handlePlay = (): void => controller.onPlay();
      const handleVisibility = (): void => {
        if (document.visibilityState === "visible") {
          controller.onVisible();
        }
      };

      media.addEventListener("play", handlePlay);
      document.addEventListener("visibilitychange", handleVisibility);

      return function detach(): void {
        media.removeEventListener("play", handlePlay);
        document.removeEventListener("visibilitychange", handleVisibility);
      };
    },
  };

  return controller;
}

// ---------------------------------------------------------------------------
// Type guards for heartbeat response bodies
// ---------------------------------------------------------------------------

interface OkHeartbeatResponse {
  ok: true;
  token: string;
  expires: number;
}

interface CappedHeartbeatResponse {
  ok: false;
  reason: "capped";
}

function isOkResponse(body: unknown): body is OkHeartbeatResponse {
  return (
    typeof body === "object" &&
    body !== null &&
    (body as Record<string, unknown>).ok === true &&
    typeof (body as Record<string, unknown>).token === "string" &&
    typeof (body as Record<string, unknown>).expires === "number"
  );
}

function isCappedResponse(body: unknown): body is CappedHeartbeatResponse {
  return (
    typeof body === "object" &&
    body !== null &&
    (body as Record<string, unknown>).ok === false &&
    (body as Record<string, unknown>).reason === "capped"
  );
}
