// LE-1 — getActiveEnrollment. The shared access gate that decides whether a user
// may watch a given course. It mirrors validateSession (session-guard.ts): pure
// logic over an injected store so it tests offline, with the Prisma-backed store
// supplied at the call site (the watch route today; Lane C's mintToken next —
// C2 consumes this same function so the tested gate is the one shipping).
//
// Refuse is reason-typed so callers render the right message:
//   none    — not enrolled (or the row is gone)
//   expired — a duration enrollment whose window has passed
//   capped  — watch-time budget exhausted (the anti-share lever)
// Expiry is checked before the cap so the harder gate wins when both fail.

export interface EnrollmentRow {
  id: string;
  userId: string;
  courseId: string;
  watchSecondsUsed: number;
  watchCapSeconds: number | null;
  expiresAt: Date | null;
}

export interface EnrollmentStore {
  findByUserAndCourse(
    userId: string,
    courseId: string,
  ): Promise<EnrollmentRow | null>;
}

export type EnrollmentRefuseReason = "none" | "expired" | "capped";

export type EnrollmentResult =
  | { ok: true; enrollment: EnrollmentRow }
  | { ok: false; reason: EnrollmentRefuseReason };

/**
 * Resolve whether `userId` has live access to `courseId`. Returns the enrollment
 * when it exists, is unexpired, and is under its watch-time cap; otherwise a
 * reason-typed refusal. Expiry is non-strict (`expiresAt == now` is expired) and
 * the cap is inclusive (`watchSecondsUsed == watchCapSeconds` is capped), matching
 * the heartbeat's refuse boundary. `expiresAt == null` is lifetime;
 * `watchCapSeconds == null` is uncapped.
 */
export async function getActiveEnrollment(
  store: EnrollmentStore,
  userId: string,
  courseId: string,
  now: Date = new Date(),
): Promise<EnrollmentResult> {
  const enrollment = await store.findByUserAndCourse(userId, courseId);
  if (!enrollment) return { ok: false, reason: "none" };

  if (
    enrollment.expiresAt !== null &&
    enrollment.expiresAt.getTime() <= now.getTime()
  ) {
    return { ok: false, reason: "expired" };
  }

  if (
    enrollment.watchCapSeconds !== null &&
    enrollment.watchSecondsUsed >= enrollment.watchCapSeconds
  ) {
    return { ok: false, reason: "capped" };
  }

  return { ok: true, enrollment };
}
