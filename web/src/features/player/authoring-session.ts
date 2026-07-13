// T4 — the authoring PlaybackSession strategy (unify-player plan).
//
// Extracted from the (soon to be deleted, T6) chapter-authoring-player.tsx.
// Implements the PlaybackSession DI contract (see ./playback-session.ts) for
// the admin chapter-authoring surface:
//   - mint(lessonId): POST /api/admin/chapters/mint. NO attestation (ER3).
//   - attach(ctx): schedule the SINGLE re-mint timer that rotates
//     ctx.tokenRef in place before the current token expires. ZERO
//     heartbeat, ZERO playback-lease — authoring never calls those. Only
//     ever transitions idle -> "ok" (no reconnecting/capped/ended/takenover;
//     those are watch-only ProtectionController states).
//
// HLS-layer concerns (Hls.isSupported(), fatal network/media errors) are
// owned by PlayerCore itself, not this session (see playback-session.ts
// doc comment on MintResult) — so this file's failure-reason table omits
// "unsupported" entirely.

import type {
  MintOk,
  MintResult,
  PlaybackSession,
  SessionAttachContext,
} from "./playback-session";
import { computeRefreshDelay } from "@/features/admin/compute-refresh-delay";

// ---------------------------------------------------------------------------
// Constants (identical values to the deleted component; kept in sync — T6
// deletes the old copy, this becomes the single source of truth).
// ---------------------------------------------------------------------------

/** The ONLY network endpoint this session ever touches. No heartbeat, no lease. */
export const MINT_URL = "/api/admin/chapters/mint";

/** Re-mint this many SECONDS before the current token expires. */
const REFRESH_BUFFER_SECONDS = 30;

/** Background re-mint retry cadence: 5 retries x 5s, inside the 30s buffer. */
const REFRESH_RETRY_MS = 5000;
const REFRESH_MAX_RETRIES = 5;

// ---------------------------------------------------------------------------
// Mint failure-reason resolution (mirrors the deleted component 1:1, minus
// "unsupported" which PlayerCore now owns).
// ---------------------------------------------------------------------------

type MintFailReason =
  | "video_not_ready" // 409
  | "misconfigured" // 500 / network / parse
  | "forbidden" // 403 (not_staff / not_owner / admin_only)
  | "not_found" // 404
  | "bad_request" // 400
  | "loggedout"; // 401

const FAIL_MESSAGES: Record<MintFailReason, string> = {
  video_not_ready: "This video is still processing. Try again once it's ready.",
  misconfigured: "Video unavailable.",
  forbidden: "You don't have access to edit this course.",
  not_found: "Lesson not found.",
  bad_request: "Video unavailable.",
  loggedout: "You've been logged out.",
};

/** The terminal string surfaced when re-mint retries are exhausted. */
const UNAVAILABLE_MESSAGE = FAIL_MESSAGES.misconfigured;

/** Map a non-2xx mint response to a minimal failure reason. */
async function reasonFromResponse(res: Response): Promise<MintFailReason> {
  if (res.status === 401) return "loggedout";
  if (res.status === 404) return "not_found";
  if (res.status === 400) return "bad_request";
  if (res.status === 409) return "video_not_ready";
  if (res.status === 403) return "forbidden";
  return "misconfigured";
}

interface MintOkResponse {
  token: string;
  expires: number; // Unix seconds (Bunny CDN token expiry)
  hlsUrl: string;
  thumbToken?: string;
  thumbExpires?: number;
}

// ---------------------------------------------------------------------------
// mint — POST /api/admin/chapters/mint, mapped to MintResult.
// ---------------------------------------------------------------------------

async function mintOnce(lessonId: string): Promise<MintResult> {
  let res: Response;
  try {
    res = await fetch(MINT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lessonId }),
    });
  } catch {
    return { ok: false, message: FAIL_MESSAGES.misconfigured };
  }

  if (!res.ok) {
    const reason = await reasonFromResponse(res);
    // F12: authoring's failure-reason set doesn't map onto BootstrapFailReason
    // except for "loggedout" (the only reason shared with the watch side) —
    // everything else omits `reason`, which the terminal overlay treats as
    // "back to course" (there's no dedicated authoring exit action).
    return {
      ok: false,
      message: FAIL_MESSAGES[reason],
      reason: reason === "loggedout" ? "loggedout" : undefined,
    };
  }

  let body: MintOkResponse;
  try {
    body = (await res.json()) as MintOkResponse;
  } catch {
    return { ok: false, message: FAIL_MESSAGES.misconfigured };
  }

  const value: MintOk = {
    token: body.token,
    expires: body.expires,
    hlsUrl: body.hlsUrl,
    thumbToken: body.thumbToken,
    thumbExpires: body.thumbExpires,
  };
  return { ok: true, value };
}

// ---------------------------------------------------------------------------
// attach — schedule the single re-mint timer, silent-retry-then-terminal.
// ---------------------------------------------------------------------------

function attach(ctx: SessionAttachContext): () => void {
  let cancelled = false;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  function scheduleRefresh(expiresSeconds: number): void {
    if (timerId !== null) clearTimeout(timerId);
    const delay = computeRefreshDelay(
      expiresSeconds,
      Date.now() / 1000,
      REFRESH_BUFFER_SECONDS,
    );
    timerId = setTimeout(() => {
      timerId = null;
      void refresh();
    }, delay);
  }

  // Re-mint on the timer: fetch a fresh token, swap it into the shared
  // tokenRef in place (picked up transparently by the loader), then
  // reschedule from the new expiry. A transient failure retries silently
  // (the current token is still valid through the retry window); only once
  // retries are exhausted does the terminal error surface.
  async function refresh(retriesLeft = REFRESH_MAX_RETRIES): Promise<void> {
    const result = await mintOnce(ctx.lessonId);
    if (cancelled) return;

    if (!result.ok) {
      if (retriesLeft > 0) {
        timerId = setTimeout(() => {
          timerId = null;
          void refresh(retriesLeft - 1);
        }, REFRESH_RETRY_MS);
      } else {
        ctx.setFailMessage(UNAVAILABLE_MESSAGE);
      }
      return;
    }

    ctx.tokenRef.current = { token: result.value.token, expires: result.value.expires };
    scheduleRefresh(result.value.expires);
  }

  // The initial mint already happened (PlayerCore's bootstrap, before
  // attach() is called), so tokenRef.current is already seeded — arm the
  // first re-mint timer against ITS expiry.
  const initialExpires = ctx.tokenRef.current?.expires ?? Date.now() / 1000;
  scheduleRefresh(initialExpires);

  // Authoring only ever goes idle -> ok (no lease/heartbeat states).
  ctx.setStatus("ok");

  return () => {
    cancelled = true;
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Build the authoring PlaybackSession. No arguments: the endpoint URL,
 * retry policy, and refresh-buffer are all fixed constants (mirroring the
 * deleted component); lessonId/tokenRef/etc. are supplied per-call via
 * mint()'s argument and attach()'s ctx.
 */
export function createAuthoringSession(): PlaybackSession {
  return {
    mint: mintOnce,
    attach,
  };
}
