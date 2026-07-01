"use server";

// Branch B — T5: enroll server action. Thin glue layer mirroring
// save-position.ts: sessionGuard resolves the actor, then every branch of
// business logic (authorization, course lookup, terms resolution, per-row
// write partitioning) lives in enroll-core.ts and is unit-tested there.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, courseStore, enrollmentWriteStore } from "./stores";
import { enrollStudents, type EnrollResult } from "./enroll-core";
import type { EnrollmentOverride } from "./types";

export interface EnrollActionInput {
  courseId: string;
  studentUserIds: string[];
  override?: EnrollmentOverride;
}

export async function enrollStudentsAction(
  input: EnrollActionInput,
): Promise<EnrollResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return enrollStudents(
    { roleStore, courseStore, enrollmentWriteStore },
    {
      actorUserId: guard.user.id,
      courseId: input.courseId,
      studentUserIds: input.studentUserIds,
      override: input.override,
    },
  );
}
