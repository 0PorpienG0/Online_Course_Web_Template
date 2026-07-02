// Branch B — T6: pure revoke-enrollment decision logic. No Prisma, no
// "server-only" — mirrors the save-position-core.ts pattern (Lane D): the
// caller (revoke.ts) resolves the concrete stores and this function is fully
// unit-testable with in-memory fakes.
//
// Test-1 (locked decision from the reviewed plan): revoke of a missing
// enrollment is an idempotent no-op → ok. The authz gate MUST run BEFORE
// enrollmentWriteStore.deleteByUserCourse, so a teacher cannot probe foreign
// courses by revoking-missing (deleteByUserCourse would otherwise leak
// ownership info via a 0-vs-1 removed count on an unowned course).

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import type { RoleStore, CourseStore, EnrollmentWriteStore } from "./types";

export interface RevokeStores {
  roleStore: RoleStore;
  courseStore: CourseStore;
  enrollmentWriteStore: EnrollmentWriteStore;
}

export interface RevokeInput {
  actorUserId: string;
  courseId: string;
  studentUserId: string;
}

/**
 * `"unauthorized"` is only ever produced by the "use server" wrapper's
 * session-guard failure case — revokeEnrollment itself never returns it. It
 * is included here so RevokeResult can unify both layers' refusal shapes
 * under one type.
 */
export type RevokeReason = AdminAuthzReason | "unauthorized";

export type RevokeResult =
  | { ok: false; reason: RevokeReason }
  | { ok: true; removed: number };

/**
 * Revoke a student's enrollment in a course, gated by admin/teacher-owner
 * authorization.
 *
 * Gate order (Test-1):
 *   1. Resolve the actor's authoritative role (Arch-1: fresh from Prisma).
 *   2. Resolve ownsCourse (only meaningful for "teacher").
 *   3. authorizeAdminAction — refuse BEFORE touching the enrollment row.
 *   4. On success: deleteByUserCourse and return the removed count. A count
 *      of 0 is a successful idempotent no-op, not an error.
 */
export async function revokeEnrollment(
  stores: RevokeStores,
  input: RevokeInput,
): Promise<RevokeResult> {
  const { actorUserId, courseId, studentUserId } = input;

  // 1. Authoritative role.
  const role = await stores.roleStore.getUserRole(actorUserId);

  // 2. Ownership (only relevant for "teacher"; capabilities.ts ignores it
  //    for admin/student/null, but we still gate the lookup to avoid an
  //    unnecessary store call for non-teacher roles).
  const ownsCourse =
    role === "teacher" ? await stores.courseStore.isCourseTaughtBy(courseId, actorUserId) : false;

  // 3. Authorize BEFORE any delete — refusing here must never touch the
  //    enrollment table (proven by the test asserting zero delete calls).
  const gate = authorizeAdminAction({ action: "revoke", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 4. Delete — idempotent. removed === 0 means "already not enrolled",
  //    which is still a success outcome for revoke.
  const removed = await stores.enrollmentWriteStore.deleteByUserCourse(studentUserId, courseId);

  return { ok: true, removed };
}
