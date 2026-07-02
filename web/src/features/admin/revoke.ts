"use server";

// Branch B — T6: revokeEnrollmentAction server action.
//
// Thin glue layer: wires sessionGuard + the Prisma-backed admin stores to
// revokeEnrollment (all the testable branching logic lives in
// revoke-core.ts). Mirrors src/features/player/save-position.ts.
//
// Security invariants (proven by revoke-core.test.ts):
//   - sessionGuard() runs first — no store access at all if the caller has no
//     valid session.
//   - revokeEnrollment resolves the actor's role fresh from Prisma (Arch-1)
//     and authorizes BEFORE any delete, so a teacher cannot probe foreign
//     courses by revoking a non-existent enrollment.
//   - actorUserId always comes from the session (guard.user.id), never from
//     client input.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, courseStore, enrollmentWriteStore } from "./stores";
import { revokeEnrollment, type RevokeResult } from "./revoke-core";

export type { RevokeResult };

/**
 * Revoke a student's enrollment in a course. Idempotent: revoking a missing
 * enrollment is a successful no-op (`{ ok: true, removed: 0 }`).
 *
 * @param input.courseId       The course to revoke access to.
 * @param input.studentUserId  The student whose enrollment is being revoked.
 */
export async function revokeEnrollmentAction(input: {
  courseId: string;
  studentUserId: string;
}): Promise<RevokeResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return revokeEnrollment(
    { roleStore, courseStore, enrollmentWriteStore },
    {
      actorUserId: guard.user.id,
      courseId: input.courseId,
      studentUserId: input.studentUserId,
    },
  );
}
