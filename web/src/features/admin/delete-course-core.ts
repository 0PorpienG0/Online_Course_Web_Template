// T4: pure admin-direct course delete decision logic. No Prisma, no
// "server-only" — mirrors update-course-core.ts's ownsCourse resolution
// (fetch the target row via findById, derive ownership from it, which also
// doubles as the existence check) and gate ordering.
//
// Gate order:
//   1. Resolve the actor's authoritative role fresh (Arch-1: from Prisma via
//      RoleStore, never a client-supplied/session role).
//   2. Fetch the course via courseWriteStore.findById(courseId) — resolves
//      ownsCourse (course.teacherId === actorUserId) AND doubles as the
//      existence check; null -> "course_not_found".
//   3. authorizeAdminAction({action:"manageCourse", role, ownsCourse}) —
//      refuse BEFORE any write or title comparison; a refusal here triggers
//      ZERO deleteCourse calls.
//   4. Type-to-confirm guard: input.confirmationTitle (trimmed) must exactly
//      match the fetched course's title. This runs AFTER authorization —
//      deliberately, so an unauthorized caller can never use this endpoint
//      to probe/confirm another course's exact title. Mismatch ->
//      "confirmation_mismatch", ZERO deleteCourse calls.
//   5. courseWriteStore.deleteCourse(courseId) -> {ok:true}. No Bunny/video
//      cleanup here — no videos exist until PR-3; the DB cascade
//      (Course -> Enrollment -> LessonProgress, onDelete: Cascade) wipes the
//      rest.

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import type { CourseWriteStore, RoleStore } from "./types";

export interface DeleteCourseStores {
  roleStore: RoleStore;
  courseWriteStore: CourseWriteStore;
}

export interface DeleteCourseInput {
  actorUserId: string;
  courseId: string;
  /** Must exactly match the course's current title (after trim) for the
   * delete to proceed — the UI's type-to-confirm field. */
  confirmationTitle: string;
}

/**
 * "unauthorized" is only ever produced by the "use server" wrapper's
 * session-guard failure case — deleteCourse itself never returns it (same
 * convention as UpdateCourseReason / CreateCourseReason).
 */
export type DeleteCourseReason =
  | AdminAuthzReason
  | "unauthorized"
  | "course_not_found"
  | "confirmation_mismatch";

export type DeleteCourseResult = { ok: false; reason: DeleteCourseReason } | { ok: true };

export async function deleteCourse(
  stores: DeleteCourseStores,
  input: DeleteCourseInput,
): Promise<DeleteCourseResult> {
  const { actorUserId, courseId, confirmationTitle } = input;

  // 1. Authoritative role.
  const role = await stores.roleStore.getUserRole(actorUserId);

  // 2. Fetch the course — resolves ownsCourse AND the existence check.
  const course = await stores.courseWriteStore.findById(courseId);
  if (course === null) {
    return { ok: false, reason: "course_not_found" };
  }
  const ownsCourse = course.teacherId === actorUserId;

  // 3. Authorize BEFORE any write or title comparison.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 4. Type-to-confirm guard — deliberately AFTER authorization.
  if (confirmationTitle.trim() !== course.title) {
    return { ok: false, reason: "confirmation_mismatch" };
  }

  // 5. Delete.
  await stores.courseWriteStore.deleteCourse(courseId);
  return { ok: true };
}
