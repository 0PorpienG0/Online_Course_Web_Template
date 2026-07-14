"use server";

// F3 — previewCourseAction server action.
//
// Thin glue layer (mirrors revoke.ts / enroll.ts): wires sessionGuard + the
// Prisma-backed admin stores to previewCourse (all the testable branching logic
// lives in preview-core.ts). Self-enrolls a course owner/admin into their own
// (possibly draft) course, idempotently + uncapped + no-expiry, and returns the
// course slug so the client can navigate to /courses/[slug] to preview it as a
// student would.
//
// Security invariants (proven by preview-core.test.ts):
//   - sessionGuard() runs first — no store access without a valid session.
//   - previewCourse resolves the actor's role fresh from Prisma and authorizes
//     (admin, or the owning teacher) BEFORE any course probe or enrollment write.
//   - actorUserId always comes from the session (guard.user.id), never client input.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, courseStore, enrollmentWriteStore } from "./stores";
import { previewCourse, type PreviewResult } from "./preview-core";

/**
 * Self-enroll the current user into `courseId` for a preview session and return
 * the course slug. Idempotent — previewing an already-previewed course succeeds.
 *
 * @param input.courseId The course the owner/admin wants to preview.
 */
export async function previewCourseAction(input: {
  courseId: string;
}): Promise<PreviewResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "not_staff" };
  }

  return previewCourse(
    { roleStore, courseStore, enrollmentWriteStore },
    { actorUserId: guard.user.id, courseId: input.courseId },
  );
}
