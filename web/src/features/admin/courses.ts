"use server";

// T3: createCourseAction / updateCourseAction server actions.
//
// Thin glue layer: wires sessionGuard + the Prisma-backed admin stores to
// createCourse (T2, create-course-core.ts) and updateCourse (T3,
// update-course-core.ts) — all the testable branching logic lives in those
// pure core modules. Mirrors src/features/admin/register.ts.
//
// Security invariants (proven by create-course-core.test.ts /
// update-course-core.test.ts):
//   - sessionGuard() runs first — no store access at all if the caller has no
//     valid session.
//   - Both core functions resolve the actor's role fresh from Prisma (Arch-1)
//     and authorize BEFORE any write.
//   - actorUserId always comes from the session (guard.user.id), never from
//     client input. A client-supplied teacherId only ever reaches
//     create-course-core, which forces a teacher actor onto themself (D2)
//     regardless of what the client sent.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, courseStore, nodeStore } from "./stores";
import { createCourse, type CreateCourseResult } from "./create-course-core";
import { updateCourse, type UpdateCourseResult } from "./update-course-core";
import { deleteCourse, type DeleteCourseResult } from "./delete-course-core";
import { deleteVideo } from "./bunny-stream";
import type { CourseAccessType, CourseMetaPatch } from "./types";

/**
 * Admin-direct course creation. `teacherId` is only meaningful for an admin
 * actor (D2: a teacher actor is always forced onto themself by
 * create-course-core, regardless of what's sent here).
 */
export async function createCourseAction(input: {
  title: string;
  description?: string | null;
  teacherId: string;
  accessType: CourseAccessType;
  durationDays?: number | null;
  watchTimeCapHours?: number | null;
}): Promise<CreateCourseResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return createCourse(
    { roleStore, courseWriteStore: courseStore },
    {
      actorUserId: guard.user.id,
      title: input.title,
      description: input.description,
      teacherId: input.teacherId,
      accessType: input.accessType,
      durationDays: input.durationDays,
      watchTimeCapHours: input.watchTimeCapHours,
    },
  );
}

/**
 * Admin-direct course metadata update. `ownsCourse` is resolved inside
 * update-course-core from the target course's own teacherId — never trusted
 * from the client.
 */
export async function updateCourseAction(input: {
  courseId: string;
  patch: CourseMetaPatch;
}): Promise<UpdateCourseResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return updateCourse(
    { roleStore, courseWriteStore: courseStore },
    {
      actorUserId: guard.user.id,
      courseId: input.courseId,
      patch: input.patch,
    },
  );
}

/**
 * Admin-direct course delete (type-to-confirm). `ownsCourse` is resolved
 * inside delete-course-core from the target course's own teacherId — never
 * trusted from the client. The confirmation-title check runs AFTER
 * authorization inside delete-course-core, so an unauthorized caller can
 * never use this action to probe another course's exact title.
 *
 * T4 (PR-3B): also best-effort cleans up every Bunny video under the whole
 * course. Mirrors content-nodes.ts's deleteNodeAction — the pure
 * delete-course-core stays untouched (no Bunny calls inside it); all cleanup
 * wiring lives in this thin wrapper.
 */
export async function deleteCourseAction(input: {
  courseId: string;
  confirmationTitle: string;
}): Promise<DeleteCourseResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  // Enumerate BEFORE the core delete — the Course→ContentNode cascade wipes
  // the rows. Result is discarded below if the core refuses (zero Bunny
  // calls).
  const guids = await nodeStore.listCourseVideoGuids(input.courseId);

  const result = await deleteCourse(
    { roleStore, courseWriteStore: courseStore },
    {
      actorUserId: guard.user.id,
      courseId: input.courseId,
      confirmationTitle: input.confirmationTitle,
    },
  );

  // Best-effort, ONLY after the core authorized + deleted. SECURITY: a
  // non-owner, an unauthorized caller, or a confirmation mismatch all yield
  // result.ok === false → zero Bunny calls.
  if (result.ok) {
    await Promise.all(guids.map((guid) => deleteVideo(guid).catch(() => {})));
  }
  return result;
}
