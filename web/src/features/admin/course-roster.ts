"use server";

// F3 — listCourseRosterAction server action.
//
// Thin glue layer: wires sessionGuard + the Prisma-backed admin stores to
// listCourseRoster (all the testable branching/exclusion logic lives in
// course-roster-core.ts). Mirrors revoke.ts.
//
// Security invariants (proven by course-roster-core.test.ts):
//   - sessionGuard() runs first — no store access at all if the caller has no
//     valid session.
//   - listCourseRoster resolves the actor's role fresh from Prisma (Arch-1)
//     and authorizes BEFORE any enrollment/course read.
//   - actorUserId always comes from the session (guard.user.id), never from
//     client input.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, courseStore, enrollmentListStore } from "./stores";
import { listCourseRoster, type CourseRosterResult } from "./course-roster-core";

/**
 * List the students enrolled in a course (admin sees any course, teacher
 * only a course they own), with the course's own teacher excluded.
 *
 * @param input.courseId The course whose roster is being requested.
 */
export async function listCourseRosterAction(input: {
  courseId: string;
}): Promise<CourseRosterResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return listCourseRoster(
    { roleStore, courseStore, enrollmentListStore },
    {
      actorUserId: guard.user.id,
      courseId: input.courseId,
    },
  );
}
