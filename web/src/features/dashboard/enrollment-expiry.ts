/**
 * Fix 1 — shared expiry predicate for enrolled-course display.
 *
 * Mirrors the enrollment guard's boundary exactly
 * (src/shared/auth/enrollment-guard.ts, getActiveEnrollment): expiry is
 * non-strict, so `expiresAt === now` counts as expired. Keeping this in one
 * pure, dependency-free place means the dashboard/course-card "Expired"
 * treatment and the detail-page renew gate can never drift apart.
 */
export function isEnrollmentExpired(
  expiresAt: Date | null,
  now: Date = new Date(),
): boolean {
  return expiresAt !== null && expiresAt.getTime() <= now.getTime();
}
