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
import { roleStore, courseStore } from "./stores";
import { createCourse, type CreateCourseResult } from "./create-course-core";
import { updateCourse, type UpdateCourseResult } from "./update-course-core";
import { deleteCourse, type DeleteCourseResult } from "./delete-course-core";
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
 */
export async function deleteCourseAction(input: {
  courseId: string;
  confirmationTitle: string;
}): Promise<DeleteCourseResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return deleteCourse(
    { roleStore, courseWriteStore: courseStore },
    {
      actorUserId: guard.user.id,
      courseId: input.courseId,
      confirmationTitle: input.confirmationTitle,
    },
  );
}
