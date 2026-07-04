"use server";

// T2 — enrollable-courses server action. Thin glue layer mirroring enroll.ts:
// sessionGuard resolves the actor, then all of the role→scope decision logic
// (admin→all, teacher→owned, student/null→[]) lives in
// enrollable-courses-core.ts and is unit-tested there.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, courseStore } from "./stores";
import { listEnrollableCourses } from "./enrollable-courses-core";
import type { CourseOption } from "./types";

export async function listEnrollableCoursesAction(): Promise<CourseOption[]> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    // Defense-in-depth: no session means nothing to enroll into.
    return [];
  }

  return listEnrollableCourses(
    { roleStore, courseStore },
    { actorUserId: guard.user.id },
  );
}
