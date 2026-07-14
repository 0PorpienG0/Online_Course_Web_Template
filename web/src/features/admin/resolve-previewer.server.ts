import "server-only";

// F3 — the real, store-bound preview-privilege resolver. Binds the Prisma-backed
// roleStore + courseStore to preview-core's pure `resolveIsPreviewer` predicate so
// every F11 gate site (authorize-lesson via the mint/heartbeat routes,
// load-watch-payload, the course-home page) can ask a single question —
// "is this authenticated user allowed to see this course's draft content?" —
// without each re-wiring the stores. Server-only: it must never run client-side,
// and `userId` must always come from the authenticated session, never client input.

import { roleStore, courseStore } from "./stores";
import { resolveIsPreviewer } from "./preview-core";

/**
 * True iff `userId` is an admin or the teacher who owns `courseId`. Resolved
 * fresh from Prisma on every call (Arch-1) — never cached or client-supplied.
 */
export function isCoursePreviewer(
  userId: string,
  courseId: string,
): Promise<boolean> {
  return resolveIsPreviewer({ roleStore, courseStore }, userId, courseId);
}
