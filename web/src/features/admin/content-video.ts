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
import { createVideo, getVideoStatus, mintTusUpload, deleteVideo, type MintTusUploadResult } from "./bunny-stream";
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

  // Capture any prior Bunny guid BEFORE attachVideo overwrites it
  // (setBunnyGuid), so the now-orphaned video can be cleaned up once the
  // replacement is attached. This reads our own store, not Bunny; the
  // deleteVideo below is gated on attachVideo success, so a refused/
  // unauthorized caller triggers zero Bunny calls (mirrors deleteNodeAction).
  const priorRef = await nodeStore.getVideoRef(input.lessonId);
  const priorGuid = priorRef?.bunnyVideoId ?? null;

  const result = await attachVideo(stores, {
    actorUserId: guard.user.id,
    lessonId: input.lessonId,
    title: input.title,
  });
  if (!result.ok) {
    return result;
  }

  // Seed the liveness deadline (NOT the tus signature expiry — that no longer
  // drives failure detection) BEFORE the deleteVideo/mint below. attachVideo
  // just set bunnyStatus="uploading" but left any prior (past) deadline in
  // place; on a re-upload over an errored lesson that stale past deadline
  // would let a concurrent reconcile floor the row straight back to "errored"
  // during the deleteVideo network window. Writing a fresh now+GRACE_MS
  // deadline here closes that race so "uploading" never coexists with a past
  // deadline. While the client actively uploads it extends this every ~30s via
  // heartbeatUploadAction; a dead client stops beating and the deadline lapses
  // ~GRACE_MS after the last beat, letting the expiry floor flip to errored.
  // Called on the concrete nodeStore (not the pure-core `stores` object) since
  // this is purely a side effect, not part of VideoAttachStores' typed contract.
  await nodeStore.setUploadDeadline(input.lessonId, new Date(Date.now() + GRACE_MS));

  // Best-effort Bunny cleanup of the prior upload being replaced (e.g. an
  // interrupted/errored one). attachVideo has already pointed the lesson at
  // the new guid, so the prior guid now references nothing — delete it even if
  // minting the tus upload fails below. SECURITY: only runs after attachVideo
  // authorized + succeeded → a refused caller deletes nothing. Swallowed like
  // content-nodes/courses cleanup: the replacement is already attached, so a
  // failed delete must not fail the action. The guid-inequality guard is
  // belt-and-suspenders (createVideo always mints a fresh guid) so we can never
  // delete the video we just attached.
  if (priorGuid !== null && priorGuid !== result.guid) {
    await deleteVideo(priorGuid).catch(() => {});
  }

  const upload = mintTusUpload(result.guid);
  if (!upload.ok) {
    // The video row now has a guid but we couldn't sign the upload — that's
    // a config error surfaced to the caller. The deadline was already seeded
    // above, and the client's !res.ok path calls markUploadInterruptedAction
    // (tighten to now) so recovery still fires. Reconciling/cleaning up the
    // orphaned guid is 3B's job (poll/reconcile/cleanup), out of scope here.
    return { ok: false, reason: "misconfigured" };
  }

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
