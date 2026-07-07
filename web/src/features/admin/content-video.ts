"use server";

// T7 (PR-3A): createVideoAction / refreshStatusAction server actions.
//
// Thin glue layer: wires sessionGuard + the Prisma-backed admin stores + the
// real Bunny gateway to the pure core functions in video-attach-core.ts — all
// the testable branching logic lives there. Mirrors content-nodes.ts.
//
// Security invariants:
//   - sessionGuard() runs first — no store/bunny/core access at all if the
//     caller has no valid session (proven by content-video.test.ts).
//   - actorUserId always comes from the session (guard.user.id), never from
//     client input (proven by video-attach-core.test.ts).

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, courseStore, nodeStore } from "./stores";
import { createVideo, getVideoStatus, mintTusUpload, type MintTusUploadResult } from "./bunny-stream";
import {
  attachVideo,
  resolveStatus,
  markUploadInterrupted,
  extendUploadDeadline,
  GRACE_MS,
  type ResolveStatusResult,
  type MarkUploadInterruptedResult,
  type ExtendUploadDeadlineResult,
  type VideoAttachReason,
} from "./video-attach-core";

const stores = {
  roleStore,
  courseStore,
  nodeStore,
  bunny: { createVideo, getVideoStatus },
};

export type CreateVideoActionResult =
  | { ok: false; reason: VideoAttachReason | "misconfigured" }
  | { ok: true; guid: string; upload: Extract<MintTusUploadResult, { ok: true }> };

export async function createVideoAction(input: {
  lessonId: string;
  title: string;
}): Promise<CreateVideoActionResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  const result = await attachVideo(stores, {
    actorUserId: guard.user.id,
    lessonId: input.lessonId,
    title: input.title,
  });
  if (!result.ok) {
    return result;
  }

  const now = new Date();

  const upload = mintTusUpload(result.guid);
  if (!upload.ok) {
    // The video row now has a guid but we couldn't sign the upload — that's
    // a config error surfaced to the caller. Reconciling/cleaning up the
    // orphaned guid is 3B's job (poll/reconcile/cleanup), out of scope here.
    return { ok: false, reason: "misconfigured" };
  }

  // Seed the liveness deadline (NOT the tus signature expiry — that no
  // longer drives failure detection). While the client actively uploads it
  // extends this deadline every ~30s via heartbeatUploadAction; a dead
  // client stops beating and the deadline lapses ~GRACE_MS after the last
  // beat, letting the expiry floor flip the row to errored. Called on the
  // concrete nodeStore (not the pure-core `stores` object) since this is
  // purely a side effect, not part of VideoAttachStores' typed contract.
  await nodeStore.setUploadDeadline(input.lessonId, new Date(now.getTime() + GRACE_MS));

  return { ok: true, guid: result.guid, upload };
}

export async function refreshStatusAction(input: {
  lessonId: string;
}): Promise<ResolveStatusResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return resolveStatus(stores, {
    actorUserId: guard.user.id,
    lessonId: input.lessonId,
    now: new Date(),
  });
}

export async function markUploadInterruptedAction(input: {
  lessonId: string;
}): Promise<MarkUploadInterruptedResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return markUploadInterrupted(stores, {
    actorUserId: guard.user.id,
    lessonId: input.lessonId,
    now: new Date(),
  });
}

export async function heartbeatUploadAction(input: {
  lessonId: string;
}): Promise<ExtendUploadDeadlineResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return extendUploadDeadline(stores, {
    actorUserId: guard.user.id,
    lessonId: input.lessonId,
    now: new Date(),
  });
}
