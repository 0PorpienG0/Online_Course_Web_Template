// F3 — pure per-course student roster decision logic. No Prisma, no
// "server-only" — mirrors revoke-core.ts / revoke-list-core.ts: the caller
// (course-roster.ts) resolves the concrete stores and this function is fully
// unit-testable with in-memory fakes.
//
// Gate ordering (mirrors revoke-core.ts's Test-1 invariant): the authz gate
// runs BEFORE any enrollment/course store call, so a teacher cannot probe a
// foreign course's roster. On success, the course's own teacher (whose
// self-enrollment is used to preview the course) is filtered out of the
// returned students — the roster is students, not "everyone with an
// enrollment row".

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import type { RoleStore, CourseOwnershipStore, CourseWriteStore, CourseRosterListStore, CourseStudentRow } from "./types";

export interface CourseRosterStores {
  roleStore: RoleStore;
  courseStore: CourseOwnershipStore & Pick<CourseWriteStore, "findById">;
  enrollmentListStore: CourseRosterListStore;
}

export interface CourseRosterInput {
  actorUserId: string;
  courseId: string;
}

/**
 * `"unauthorized"` is only ever produced by the "use server" wrapper's
 * session-guard failure case — listCourseRoster itself never returns it. It
 * is included here so CourseRosterResult can unify both layers' refusal
 * shapes under one type (mirrors RevokeReason in revoke-core.ts).
 */
export type CourseRosterReason = AdminAuthzReason | "unauthorized";

export type CourseRosterResult =
  | { ok: false; reason: CourseRosterReason }
  | { ok: true; students: CourseStudentRow[] };

/**
 * List the students enrolled in a course, gated by admin/teacher-owner
 * authorization (same `manageCourse` gate as the course editor's save).
 *
 * Gate order:
 *   1. Resolve the actor's authoritative role (Arch-1: fresh from Prisma).
 *   2. Resolve ownsCourse (only meaningful for "teacher").
 *   3. authorizeAdminAction — refuse BEFORE touching any enrollment/course row.
 *   4. On success: fetch the roster + the course's teacherId, and filter out
 *      the teacher's own self-enrollment (their preview access, not a
 *      student).
 */
export async function listCourseRoster(
  stores: CourseRosterStores,
  input: CourseRosterInput,
): Promise<CourseRosterResult> {
  const { actorUserId, courseId } = input;

  // 1. Authoritative role.
  const role = await stores.roleStore.getUserRole(actorUserId);

  // 2. Ownership (only relevant for "teacher"; capabilities.ts ignores it
  //    for admin/student/null, but we still gate the lookup to avoid an
  //    unnecessary store call for non-teacher roles).
  const ownsCourse =
    role === "teacher" ? await stores.courseStore.isCourseTaughtBy(courseId, actorUserId) : false;

  // 3. Authorize BEFORE any read — refusing here must never touch the
  //    enrollment/course tables (proven by the tests asserting zero calls).
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 4. Fetch the roster and the course's teacherId in parallel, then exclude
  //    the teacher's own row. A missing course (findById -> null) has no
  //    teacherId to exclude, so the roster is returned unfiltered.
  const [students, course] = await Promise.all([
    stores.enrollmentListStore.listStudentsInCourse(courseId),
    stores.courseStore.findById(courseId),
  ]);

  const teacherId = course?.teacherId ?? null;
  const filtered = teacherId === null ? students : students.filter((s) => s.userId !== teacherId);

  return { ok: true, students: filtered };
}
