// T3 — resolveEnrollmentTerms. The single place the course policy's HOURS/DAYS
// units are converted into the DB-ready SECONDS/absolute-timestamp shape stored
// on Enrollment (watchCapSeconds, expiresAt). The Prisma schema comment on
// Enrollment.watchCapSeconds warns never to copy the hours value in directly —
// this function is that one conversion boundary, mirroring the injected-`now`
// pattern in shared/auth/enrollment-guard.ts (getActiveEnrollment) so it stays
// pure and deterministic under test.
//
// Override semantics (see EnrollmentOverride in ./types): a field that is
// `undefined` (or the override itself omitted) falls back to the course
// default; an explicit `null` means "uncapped" (watchTimeCapHours) or
// "lifetime" (durationDays), even when the course itself has a cap/duration.

import type { CoursePolicy, EnrollmentOverride, EnrollmentTerms } from "./types";

const SECONDS_PER_HOUR = 3600;
const MS_PER_DAY = 86_400_000;

export function resolveEnrollmentTerms(
  course: CoursePolicy,
  override?: EnrollmentOverride,
  now: Date = new Date(),
): EnrollmentTerms {
  const effectiveCapHours =
    override && "watchTimeCapHours" in override && override.watchTimeCapHours !== undefined
      ? override.watchTimeCapHours
      : course.watchTimeCapHours;

  const watchCapSeconds =
    effectiveCapHours == null ? null : effectiveCapHours * SECONDS_PER_HOUR;

  const effectiveDurationDays =
    override && override.durationDays !== undefined
      ? override.durationDays
      : course.durationDays;

  const expiresAt =
    effectiveDurationDays == null
      ? null
      : new Date(now.getTime() + effectiveDurationDays * MS_PER_DAY);

  return { watchCapSeconds, expiresAt };
}
