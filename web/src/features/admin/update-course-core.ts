// T3: pure admin-direct course metadata update decision logic. No Prisma, no
// "server-only" — mirrors create-course-core.ts's "validate before any store
// call" gate and enroll-core.ts's ownsCourse resolution (fetch the target row,
// derive ownership from it) rather than a dedicated isCourseTaughtBy probe,
// since the update path already needs the full row to know the course exists.
//
// Gate order:
//   1. Validate the patch — zero store calls on failure (not even
//      getUserRole): title, if present, must be non-empty after trim;
//      accessType === "duration" requires a positive finite durationDays.
//   2. Resolve the actor's authoritative role fresh (Arch-1: from Prisma via
//      RoleStore, never a client-supplied/session role).
//   3. Fetch the course via courseWriteStore.findById(courseId) — this both
//      resolves ownsCourse (course.teacherId === actorUserId) AND doubles as
//      the existence check; null -> "course_not_found".
//   4. authorizeAdminAction({action:"manageCourse", role, ownsCourse}) —
//      refuse BEFORE any write; a refusal here triggers ZERO updateMeta calls.
//   5. courseWriteStore.updateMeta(courseId, patch) -> {ok:true}, catching a
//      P2002 on the editable `slug` and surfacing it as "slug_unavailable"
//      (mirrors create-course-core's insert-then-catch, minus the retry loop:
//      an edit targets one caller-chosen slug, so there is nothing to bump to).

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import { isUniqueViolation } from "./is-unique-violation";
import type { CourseMetaPatch, CourseWriteStore, RoleStore } from "./types";

export interface UpdateCourseStores {
  roleStore: RoleStore;
  courseWriteStore: CourseWriteStore;
}

export interface UpdateCourseInput {
  actorUserId: string;
  courseId: string;
  patch: CourseMetaPatch;
}

/**
 * "unauthorized" is only ever produced by the "use server" wrapper's
 * session-guard failure case — updateCourse itself never returns it (same
 * convention as CreateCourseReason / RegisterReason).
 */
export type UpdateCourseReason =
  | AdminAuthzReason
  | "unauthorized"
  | "invalid_input"
  | "course_not_found"
  | "slug_unavailable";

export type UpdateCourseResult = { ok: false; reason: UpdateCourseReason } | { ok: true };

function isValidPatch(patch: CourseMetaPatch): boolean {
  if (patch.title !== undefined && patch.title.trim().length === 0) {
    return false;
  }
  if (patch.slug !== undefined && patch.slug.trim().length === 0) {
    return false;
  }
  if (patch.accessType === "duration") {
    const durationDays = patch.durationDays;
    if (typeof durationDays !== "number" || !Number.isFinite(durationDays) || durationDays <= 0) {
      return false;
    }
  }
  return true;
}

export async function updateCourse(
  stores: UpdateCourseStores,
  input: UpdateCourseInput,
): Promise<UpdateCourseResult> {
  const { actorUserId, courseId, patch } = input;

  // 1. Validate — zero store calls on failure.
  if (!isValidPatch(patch)) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(actorUserId);

  // 3. Fetch the course — resolves ownsCourse AND the existence check.
  const course = await stores.courseWriteStore.findById(courseId);
  if (course === null) {
    return { ok: false, reason: "course_not_found" };
  }
  const ownsCourse = course.teacherId === actorUserId;

  // 4. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Write — catch a slug unique-violation and surface it cleanly rather
  //    than letting an unhandled P2002 crash the "use server" action.
  try {
    await stores.courseWriteStore.updateMeta(courseId, patch);
  } catch (e) {
    if (isUniqueViolation(e)) {
      return { ok: false, reason: "slug_unavailable" };
    }
    throw e; // never silently swallow a non-collision error
  }
  return { ok: true };
}
