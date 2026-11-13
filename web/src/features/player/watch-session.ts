// T2 — the watch PlaybackSession: video-protect mint + full ProtectionController
// (heartbeat/lease/access-check). This is a faithful MOVE of the logic that used
// to live inline in PlayerCore's mount effect (the `fetch("/api/video-protect/mint")`
// block and the `createProtectionController` wiring) — no behavior change.
//
// See playback-session.ts for the DI contract this implements.

import {
  createProtectionController,
  type ProtectionController,
} from "@/features/video-protect/controller";
import type {
  MintOk,
  MintResult,
  PlaybackSession,
  SessionAttachContext,
} from "./playback-session";
import { WATCH_COPY } from "./watch-copy";

// ---------------------------------------------------------------------------
// Bootstrap failure messages
// ---------------------------------------------------------------------------

/**
 * Every terminal reason PlayerCore's bootstrap can land on. The first five are
 * driven by the watch mint endpoint's HTTP status/body (owned by this
 * session's `mint()`); "unsupported" is an HLS-layer failure PlayerCore
 * itself detects (`Hls.isSupported() === false`) and reuses this same message
 * table for — see playback-session.ts's MintResult doc comment.
 */
export type BootstrapFailReason =
  | "misconfigured" // 500 / network error / unparseable response
  | "capped" // 403 capped
  | "expired" // 403 expired
  | "none" // 403 none
  | "loggedout" // 401
  | "unsupported"; // D5: Hls.isSupported() returned false

/**
 * Terminal messages per failure reason. These strings are load-bearing — the
 * terminal overlay renders them verbatim — so they must never change without
 * an explicit, deliberate edit here (the single source of truth).
 */
export const BOOTSTRAP_MESSAGES: Record<BootstrapFailReason, string> = {
  misconfigured: WATCH_COPY.bootstrap.misconfigured,
  capped: WATCH_COPY.bootstrap.capped,
  expired: WATCH_COPY.bootstrap.expired,
  none: WATCH_COPY.bootstrap.none,
  loggedout: WATCH_COPY.bootstrap.loggedout,
  // D5: honest message for pre-MMS iPhones / old browsers.
  unsupported: WATCH_COPY.bootstrap.unsupported,
};

// Mint API response shape (200 OK body).
interface MintOkResponse {
  token: string;
  expires: number;
  hlsUrl: string;
  thumbToken?: string;
  thumbExpires?: number;
}

async function mint(lessonId: string): Promise<MintResult> {
  let response: Response;
  try {
    response = await fetch("/api/video-protect/mint", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lessonId }),
    });
  } catch {
    return { ok: false, message: BOOTSTRAP_MESSAGES.misconfigured, reason: "misconfigured" };
  }

  if (!response.ok) {
    let reason: BootstrapFailReason = "misconfigured";
    if (response.status === 401) {
      reason = "loggedout";
    } else if (response.status === 403) {
      try {
        const body = (await response.json()) as { reason?: string };
        if (body.reason === "capped") reason = "capped";
        else if (body.reason === "expired") reason = "expired";
        else if (body.reason === "none") reason = "none";
      } catch {
        // fallthrough — use default "misconfigured"
      }
    }
    return { ok: false, message: BOOTSTRAP_MESSAGES[reason], reason };
  }

  let body: MintOkResponse;
  try {
    body = (await response.json()) as MintOkResponse;
  } catch {
    return { ok: false, message: BOOTSTRAP_MESSAGES.misconfigured, reason: "misconfigured" };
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

function attach(ctx: SessionAttachContext): () => void {
  const controller: ProtectionController = createProtectionController({
    lessonId: ctx.lessonId,
    tokenRef: ctx.tokenRef,
    onStatusChange: ctx.setStatus,
    onRemaining: ctx.setRemaining,
  });
  const detach = controller.attach(ctx.video);
  // Fire one access-check beat so access is confirmed (status → "ok") right
  // away. Without it, status stays "idle" and the play button — gated on
  // status==="ok" — is disabled, so the player looks broken (black box, no
  // way to start). accessCheck() resets the server clock to null instead of
  // advancing it to now, so the idle gap between mount and the first play is
  // never credited. It still retries/surfaces "reconnecting" on error.
  //
  // We deliberately do NOT arm the heartbeat interval here. The interval is
  // play-driven: attach() wires the `play` event → onPlay (which arms it)
  // and `pause` → onPause (which tears it down). Arming it at mount is what
  // used to drain watch time before playback ever started.
  void controller.accessCheck();

  return () => {
    detach();
    controller.stop();
  };
}

/**
 * The watch strategy. Mints via `/api/video-protect/mint` and drives the full
 * ProtectionController (heartbeat/lease/access-check) — the DEFAULT session
 * PlayerCore's watch consumers (CoursePlayer) inject.
 */
export function createWatchSession(): PlaybackSession {
  return { mint, attach };
}
