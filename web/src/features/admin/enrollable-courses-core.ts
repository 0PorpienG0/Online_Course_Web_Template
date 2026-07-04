// T1 — actor-scoped course listing for the admin "Enroll students" dropdown.
// Pure core, injected stores, mirrors the enroll-core.ts DI pattern (stores
// object first arg, input object second).
//
// This is a UI convenience filter only — it narrows what the dropdown shows
// so a teacher isn't presented courses they can't enroll into. The real
// authorization gate for the enroll mutation itself stays in enroll-core.ts's
// authorizeAdminAction({action:"enroll", ...}) call; nothing here replaces it.
//
// Role → scope mapping (mirrors, and must never drift from, what
// authorizeAdminAction({action:"enroll", role, ownsCourse}) would grant):
//   admin    → every course (courseStore.listForSelect()).
//   teacher  → only courses they teach (courseStore.listOwnedBy(actorUserId)).
//   student  → [] — the gate would deny "not_staff" regardless of ownsCourse.
//   null     → [] — deleted/unknown user, same "not_staff" denial as student.
//
// For student/null we return [] WITHOUT calling courseStore at all. This is a
// defense-in-depth, should-never-run guard: the page layout already bounces
// non-staff users before this ever runs, so there is no legitimate caller that
// needs the query, and skipping it avoids an unnecessary Prisma round-trip.

import type { RoleStore, CourseStore, CourseOption } from "./types";

export interface ListEnrollableCoursesStores {
  roleStore: RoleStore;
  courseStore: CourseStore;
}

export interface ListEnrollableCoursesInput {
  actorUserId: string;
}

export async function listEnrollableCourses(
  stores: ListEnrollableCoursesStores,
  input: ListEnrollableCoursesInput,
): Promise<CourseOption[]> {
  const { roleStore, courseStore } = stores;
  const { actorUserId } = input;

  // Arch-1: role read fresh from Prisma per call, never cached/session-derived.
  const role = await roleStore.getUserRole(actorUserId);

  if (role === "admin") {
    return courseStore.listForSelect();
  }

  if (role === "teacher") {
    return courseStore.listOwnedBy(actorUserId);
  }

  // role === "student" or role === null: no staff privilege at all — mirrors
  // authorizeAdminAction's "not_staff" denial. No courseStore call at all.
  return [];
}
