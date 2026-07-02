"use server";

// T7 — staff-gated enrollment listing for the user-first admin revoke UI.
// Mirrors search-students.ts: the /admin layout already bounces non-staff,
// but this action is independently callable, so it re-derives the actor from
// the session and hands off to the pure, already-tested listEnrollmentsForUser
// (revoke-list-core.ts), which does the admin/teacher/student scoping. No
// session → []. actorUserId always comes from the session, never client input.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, enrollmentListStore } from "./stores";
import { listEnrollmentsForUser } from "./revoke-list-core";
import type { EnrolledCourseRow } from "./types";

export async function listEnrollmentsForUserAction(targetUserId: string): Promise<EnrolledCourseRow[]> {
  const guard = await sessionGuard();
  if (!guard.ok) return [];

  return listEnrollmentsForUser(
    { roleStore, enrollmentListStore },
    { actorUserId: guard.user.id, targetUserId },
  );
}
