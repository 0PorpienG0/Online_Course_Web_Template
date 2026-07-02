// User-first revoke UI — read side. Pure decision logic (no Prisma, no
// "server-only") mirroring revoke-core.ts: the caller resolves the concrete
// stores and this function is fully unit-testable with in-memory fakes.
//
// Scope table (A2 LOCKED):
//   actor "admin"   → ALL of the target user's enrollments.
//   actor "teacher" → ONLY enrollments in courses the teacher OWNS (SQL
//                     owner filter — no over-fetch, no N+1, no leak of
//                     other teachers' courses).
//   actor "student" → [].
//   actor null      → [].
// This is a read, so there is no authz "reason" refusal shape (unlike
// revoke-core's RevokeResult) — non-staff simply see an empty list. For
// student/null we make NO enrollmentListStore call at all (the /admin
// layout already bounces non-staff before this ever runs; this is
// defense-in-depth, not the primary gate).

import type { RoleStore, EnrollmentListStore, EnrolledCourseRow } from "./types";

export interface RevokeListStores {
  roleStore: RoleStore;
  enrollmentListStore: EnrollmentListStore;
}

export interface RevokeListInput {
  actorUserId: string;
  targetUserId: string;
}

export async function listEnrollmentsForUser(
  stores: RevokeListStores,
  input: RevokeListInput,
): Promise<EnrolledCourseRow[]> {
  const { actorUserId, targetUserId } = input;

  const role = await stores.roleStore.getUserRole(actorUserId);

  if (role === "admin") {
    return stores.enrollmentListStore.listAllForUser(targetUserId);
  }

  if (role === "teacher") {
    return stores.enrollmentListStore.listOwnedForUser(targetUserId, actorUserId);
  }

  // student or null — no store call.
  return [];
}
