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
//   - onPause()   → final best-effort pause beat + TEAR DOWN interval
//   - onVisible() → immediate beat + (re)start interval (only when not paused)
//   - interval    → fire every BEAT_SECONDS while playing
//
//   The interval's lifecycle is strictly play-driven: it is armed only by
//   onPlay/onVisible and torn down by onPause. There is no public start(); the
//   mount path fires a single accessCheck() beat (see below) and lets the first
//   `play` event arm the interval. This is what makes "every BEAT_SECONDS while
//   playing" true rather than aspirational — the old code armed the interval at
//   mount and never gated it, so it credited watch time while paused/idle.
//
// Three beat kinds (resetClock × bestEffort):
//   - normal  (beatNow / onPlay / onVisible / interval): advance the server
//     clock to now, surface errors → reconnecting + retry.
//   - pause   (onPause): reset the server clock to null so the resume gap isn't
//     counted; best-effort — a paused video stays silent on network error.
//   - access  (accessCheck, mount): reset the server clock to null so the idle
//     gap BEFORE the first play isn't counted, but keep normal retry — the play
//     button is gated on this beat, so a silent failure would strand the player.
//
// Heartbeat outcomes (Decision 3):
//   HTTP 401                    → status "loggedout", stop beating
//   HTTP 403 none/expired       → status "ended",    stop beating (access gone, not transient)
//   {ok:false,"capped"}         → status "capped",    stop beating
//   {ok:false,"taken_over"}     → status "takenover", stop beating (another
//                                 device claimed the lease — NOT a network
//                                 error; see CQ-R1 below)
//   {ok:true,token,...}         → overwrite ref, status "ok"
//   network/fetch error         → status "reconnecting" + exponential-backoff retry
//
// A 403 is terminal: the enrollment is gone or expired and retrying will never
// recover it. Treating it as a network error (the pre-fix behaviour) left the
// client in a perpetual "reconnecting" loop hammering the server forever.
//
// CQ-R1 (auth-rework): a 200 {ok:false, reason:"taken_over"} body previously
// matched neither isOkResponse nor isCappedResponse and fell through to the
// unknown-shape branch → handleNetworkError() → an endless "reconnecting"
// retry loop. "takenover" is terminal (like capped/ended) but REVIVABLE: a
// later onPlay() clears `stopped` and claims the lease again, same as the
// capped/ended revival path.
//
// Lease matrix (A3, concurrency-cap-of-1): every beat carries a `lease` knob
// alongside the existing resetClock/bestEffort ones —
//   "none"  → no playbackToken/claim sent (probe / access-check; server skips
//             the lease check entirely).
//   "claim" → playbackToken + claim:true (onPlay only — this is the one place
//             a FRESH token is minted, via the injectable `genToken` dep).
//   "renew" → playbackToken + claim:false (every other beat: onVisible,
//             interval, retry, onPause — all reuse the current token).
// The token itself lives in a closure var, seeded to null and overwritten only
// by onPlay(). If a "claim"/"renew" beat fires before any token exists, the
// playbackToken/claim fields are omitted entirely (never sent as null).
//
// Testability:
//   All timing (setTimeout/setInterval), fetch, and now() are injectable via
//   ControllerDeps. Vitest fake timers own the clock; a mock fetch owns the
//   network. No real I/O in tests. Token generation is injectable too
//   (`genToken`) — the default calls `crypto.randomUUID()`, but going through
//   the beats never calls it directly since jsdom's crypto support is flaky.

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
  | "loggedout"
  | "takenover";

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
  /**
   * Generates a fresh playback-lease token for `onPlay()`'s claim beat.
   * Default: `() => crypto.randomUUID()`. Injectable so tests get a
   * deterministic value and so `crypto.randomUUID()` is never called directly
   * inside a beat (jsdom's crypto support is flaky).
   */
  genToken?: () => string;
  onStatusChange?: (s: ProtectionStatus) => void;
  /**
   * Server-authoritative remaining watch-budget seconds from the last {ok:true}
   * heartbeat response's `remainingSeconds` field (see watch-budget.ts).
   * Called with `null` when uncapped, or when the field is absent from the
   * response (defensive — an older server or a mismatched mock body).
   */
  onRemaining?: (seconds: number | null) => void;
}

export interface ProtectionController {
  getStatus(): ProtectionStatus;
  /** Stop the interval and cancel any pending retry. Terminal. */
  stop(): void;
  /** Fire an immediate heartbeat (used by onPlay / onVisible). */
  beatNow(): Promise<void>;
  /**
   * Fire the mount access-check beat: confirm access (status → ok / terminal)
   * WITHOUT advancing the watch clock. Resets the server clock to null (like a
   * pause beat) so the first play beat credits 0 — the idle gap between mount
   * and play is never counted. Retries on error like a normal beat: the play
   * button is gated on this, so a silent failure would strand the player.
   */
  accessCheck(): Promise<void>;
  /** Fire an immediate beat and (re)start the interval. */
  onPlay(): void;
  /**
   * Fire a final best-effort pause beat (resets the server clock so the resume
   * gap isn't counted) and tear down the interval. Non-terminal: onPlay/onVisible
   * revive normally.
   */
  onPause(): void;
  /** Fire an immediate beat and (re)start the interval. */
  onVisible(): void;
  /**
   * Attach to a live HTMLMediaElement: wires `play` → onPlay, `pause` → onPause,
   * and `document.visibilitychange` → visible (only re-arms when not paused).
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
    genToken = () => crypto.randomUUID(),
    onStatusChange,
    onRemaining,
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
  // The current playback-lease token (A3). Null until the first onPlay(); set
  // ONLY by onPlay (a fresh value each time), reused by every other beat.
  let currentToken: string | null = null;
  // A claim beat that fired while another beat was already in flight (the
  // `beating` guard would otherwise drop it). onPlay has already advanced
  // currentToken, so the claim MUST still reach the server before any renew
  // reuses that token — otherwise the renew sends a token the server never
  // claimed a lease for and the device kicks ITSELF (taken_over). Deferred here
  // and fired the moment the in-flight beat completes (see beat()'s finally).
  let pendingClaim = false;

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

  // A beat has three orthogonal knobs:
  //   resetClock — send paused:true so the server sets lastBeatAt = null (don't
  //                advance the watch clock). Used by pause AND access beats.
  //   bestEffort — swallow network/parse errors silently (no reconnecting, no
  //                retry). Used by the pause beat only.
  //   lease      — "none"  → no playbackToken/claim (access-check probe).
  //                "claim" → playbackToken + claim:true (onPlay only).
  //                "renew" → playbackToken + claim:false (every other beat).
  interface BeatOptions {
    resetClock: boolean;
    bestEffort: boolean;
    lease: "none" | "claim" | "renew";
  }

  // Public beat is always a normal beat (advance clock, retry on error,
  // reuse the current lease token if one exists).
  function beatNow(): Promise<void> {
    return beat({ resetClock: false, bestEffort: false, lease: "renew" });
  }

  async function beat({ resetClock, bestEffort, lease }: BeatOptions): Promise<void> {
    // Don't beat after stop()/a terminal outcome.
    if (stopped) return;
    // Don't overlap concurrent beats (e.g., onPlay fires while the mount
    // accessCheck or an interval beat is mid-flight). A skipped pause/renew beat
    // just falls back to the resume clamp — but a skipped CLAIM must NOT be
    // lost: onPlay has already advanced currentToken, so a dropped claim leaves
    // every later renew sending an unclaimed token and the device kicks ITSELF.
    // Defer it and let the finally below fire it once this beat finishes.
    if (beating) {
      if (lease === "claim") pendingClaim = true;
      return;
    }
    beating = true;

    try {
      // Build the request body: lessonId always; paused:true when resetting
      // the clock; playbackToken+claim only when the lease knob calls for it
      // AND a token actually exists (never send playbackToken: null/undefined).
      const requestBody: Record<string, unknown> = { lessonId };
      if (resetClock) requestBody.paused = true;
      if (lease !== "none" && currentToken !== null) {
        requestBody.playbackToken = currentToken;
        requestBody.claim = lease === "claim";
      }

      let response: Response;
      try {
        response = await fetchImpl(HEARTBEAT_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        });
      } catch {
        // Best-effort beats (pause) stay silent: don't show "reconnecting" or
        // spin the retry loop for a paused video — resume falls back to the clamp.
        if (!bestEffort) handleNetworkError();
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
        if (!bestEffort) handleNetworkError();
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
        // Defensive: an absent/non-number field (older server, mismatched
        // mock body) reports as null rather than leaking `undefined` out
        // through the DI seam.
        onRemaining?.(
          typeof body.remainingSeconds === "number" ? body.remainingSeconds : null,
        );
        return;
      }

      if (isCappedResponse(body)) {
        stopped = true;
        clearInterval_();
        clearRetry();
        setStatus("capped");
        return;
      }

      if (isTakenOverResponse(body)) {
        // CQ-R1: another device claimed the lease. Terminal — NOT a network
        // error — so no reconnecting spin, no retry. Revivable: a later
        // onPlay() clears `stopped` and claims the lease again.
        stopped = true;
        clearInterval_();
        clearRetry();
        setStatus("takenover");
        return;
      }

      // Unknown response shape — treat as a network error.
      if (!bestEffort) handleNetworkError();
    } finally {
      beating = false;
      // Fire a claim that was deferred because it raced this beat (A3): the
      // fresh onPlay token must claim the lease before any renew reuses it.
      // Always CLEAR the flag here (even on a terminal outcome) so a claim that
      // raced a beat which then terminated can't linger and fire a stale,
      // redundant claim on the next onPlay() revival. Only actually beat when
      // not stopped (no point claiming once access is gone / the session died).
      if (pendingClaim) {
        pendingClaim = false;
        if (!stopped) {
          void beat({ resetClock: false, bestEffort: false, lease: "claim" });
        }
      }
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

    stop(): void {
      stopped = true;
      clearInterval_();
      clearRetry();
    },

    beatNow,

    accessCheck(): Promise<void> {
      // Reset the clock (don't start the watch timer at mount) but keep normal
      // error handling so a failed access check retries and surfaces reconnecting.
      // lease:"none" — this is a probe beat, not a claim; the server skips the
      // lease check entirely.
      return beat({ resetClock: true, bestEffort: false, lease: "none" });
    },

    onPlay(): void {
      // Revive before the immediate beat so the beat isn't skipped by the
      // stopped guard (e.g. replay after a prior terminal outcome — capped,
      // ended, or takenover).
      stopped = false;
      // A3 (LOCKED): generate a FRESH token here, assign it BEFORE beating,
      // then claim the lease with it. Every other beat reuses this value.
      currentToken = genToken();
      beat({ resetClock: false, bestEffort: false, lease: "claim" }).catch(() => {});
      startInterval();
    },

    onPause(): void {
      // Fire one best-effort pause beat (credits the partial, resets the server
      // clock to null so the resume gap isn't counted), then tear down the
      // interval. Non-terminal: leave `stopped` false so play/visible revive.
      // lease:"renew" — reuse the existing token, don't re-claim.
      beat({ resetClock: true, bestEffort: true, lease: "renew" }).catch(() => {});
      clearInterval_();
    },

    onVisible(): void {
      stopped = false;
      // lease:"renew" — reuse the existing token; only onPlay mints a fresh one.
      beat({ resetClock: false, bestEffort: false, lease: "renew" }).catch(() => {});
      startInterval();
    },

    attach(media: HTMLMediaElement): () => void {
      const handlePlay = (): void => controller.onPlay();
      const handlePause = (): void => controller.onPause();
      const handleVisibility = (): void => {
        // Only revive when the tab returns AND the video is actually playing.
        // Returning to a tab whose video is paused must NOT re-arm the interval,
        // or the paused-drain bug comes right back.
        if (document.visibilityState === "visible" && !media.paused) {
          controller.onVisible();
        }
      };

      media.addEventListener("play", handlePlay);
      media.addEventListener("pause", handlePause);
      document.addEventListener("visibilitychange", handleVisibility);

      return function detach(): void {
        media.removeEventListener("play", handlePlay);
        media.removeEventListener("pause", handlePause);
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
  /** Server-authoritative remaining watch-budget seconds; absent on older servers. */
  remainingSeconds?: number | null;
}

interface CappedHeartbeatResponse {
  ok: false;
  reason: "capped";
}

interface TakenOverHeartbeatResponse {
  ok: false;
  reason: "taken_over";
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

function isTakenOverResponse(body: unknown): body is TakenOverHeartbeatResponse {
  return (
    typeof body === "object" &&
    body !== null &&
    (body as Record<string, unknown>).ok === false &&
    (body as Record<string, unknown>).reason === "taken_over"
  );
}
