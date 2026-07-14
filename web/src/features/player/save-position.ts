"use server";

// Lane D — savePosition server action.
//
// Thin glue layer: wires sessionGuard + authorizeLesson + resolveSavePosition
// (all the testable branching logic) to the Prisma write. No business logic
// lives here; everything testable is in save-position-core.ts.
//
// POST semantics (invoked as a Server Action from a Client Component):
//   - Best-effort resume: never throw to the client. A failed save is silently
//     ignored — the player still works, the user just won't resume from the
//     exact position on reload.
//   - Returns a SavePositionResult union — { ok: true }, { ok: false,
//     kind: "skipped" } (authorized-but-refused write; not a failure), or
//     { ok: false, kind: "error" } (genuine write error) — so the caller can
//     tell an expected no-op apart from a real failure worth surfacing (F21).
//
// Write target (D6): this action upserts the per-lesson `LessonProgress` row
// (keyed by the compound `enrollmentId_lessonId` unique constraint), not the
// legacy `Enrollment.lastPositionSeconds` column. That column is kept in the
// schema but is now unread/unwritten (D5) — course-home progress and resume
// come from `LessonProgress` going forward.
//
// Security invariants (proven by save-position-core.test.ts):
//   - sessionGuard() runs first — 401 is gated before any DB access.
//   - authorizeLesson() resolves enrollmentId server-side from the session user
//     and the server-authoritative lesson row — the client never supplies an
//     enrollmentId (IDOR-safe).
//   - seconds is clamped to [0, duration] via clampPosition — the client value
//     is never written raw.
//
// F21: SavePositionResult is a discriminated union so callers can tell an
// authorized-but-refused write (kind:"skipped" — e.g. capped/expired/no
// enrollment; expected, not a failure) apart from a genuine write error
// (kind:"error" — e.g. a Prisma throw). This lets the player track
// CONSECUTIVE real errors during active playback and surface a sustained-
// failure chip after enough of them in a row, without ever alarming the user
// over an ordinary skip.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { authorizeLesson } from "@/features/video-protect/authorize-lesson";
import { isCoursePreviewer } from "@/features/admin/resolve-previewer.server";
import {
  lessonStore,
  enrollmentStore,
} from "@/features/video-protect/stores";
import { prisma } from "@/shared/db/client";
import { resolveSavePosition } from "./save-position-core";

export type SavePositionResult =
  | { ok: true }
  | { ok: false; kind: "skipped" }
  | { ok: false; kind: "error" };

/**
 * Persist the viewer's current playback position for resumption on next load,
 * and optionally stamp lesson completion.
 *
 * @param lessonId  The lesson being watched (used to resolve enrollment server-side).
 * @param seconds   Client-supplied position in seconds. Clamped to [0, duration].
 * @param duration  Server-known video duration, or null when unavailable.
 * @param completed Stamped true by the player's 'ended' event (D3). Defaults to false.
 */
export async function savePosition(
  lessonId: string,
  seconds: number,
  duration: number | null,
  completed: boolean = false,
): Promise<SavePositionResult> {
  try {
    // 1. Authenticate.
    const guard = await sessionGuard();

    // 2. Authorise — resolves lesson → enrollment and checks access gate.
    //    Pass the guard regardless; resolveSavePosition handles the !ok case.
    //    F3: thread the previewer resolver like mint/heartbeat/load-watch-payload
    //    so a course owner/admin previewing their own draft content still has
    //    resume position + completion persisted (otherwise the draft gate refuses
    //    the write and preview always restarts at 0). Server-derived, consulted
    //    lazily only when the published gate fails.
    const authorize = await authorizeLesson(
      lessonStore,
      enrollmentStore,
      guard.ok ? guard.user.id : "",
      lessonId,
      undefined,
      isCoursePreviewer,
    );

    // 3. Pure decision: combine guard + authorize + clamp into a write/skip verdict.
    const verdict = resolveSavePosition({
      guard,
      authorize,
      seconds,
      duration,
      completed,
    });

    if (!verdict.write) {
      // Gate refused or session invalid — silently skip. Not a failure: the
      // caller (player-core.tsx) must never count this toward the sustained
      // save-failure chip's error streak.
      return { ok: false, kind: "skipped" };
    }

    // 4. Upsert the server-resolved enrollment's LessonProgress row (never a
    //    client-supplied enrollmentId).
    //
    //    D3: on completion we reset positionSeconds to 0 for a clean replay
    //    and stamp completedAt. A normal mid-play save only advances
    //    positionSeconds and must NOT clear an existing completedAt — a
    //    completed lesson stays completed even when rewatched.
    await prisma.lessonProgress.upsert({
      where: {
        enrollmentId_lessonId: {
          enrollmentId: verdict.enrollmentId,
          lessonId,
        },
      },
      create: {
        enrollmentId: verdict.enrollmentId,
        lessonId,
        positionSeconds: verdict.completed ? 0 : verdict.seconds,
        completedAt: verdict.completed ? new Date() : null,
      },
      update: verdict.completed
        ? { positionSeconds: 0, completedAt: new Date() }
        : { positionSeconds: verdict.seconds },
    });

    return { ok: true };
  } catch (err) {
    // Best-effort: swallow all errors so a failed save never breaks the
    // player. Still log server-side (F21) so a sustained failure is visible
    // in server logs even though the client only sees a quiet chip.
    console.error("[save-position] write failed", err);
    return { ok: false, kind: "error" };
  }
}
