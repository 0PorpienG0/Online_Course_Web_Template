/**
 * Shared mapping from an enrolled course to the `CourseCard` prop shape.
 *
 * Both the dashboard grid and "My Courses" grid render an identical
 * `EnrolledCourse` -> `CourseCardData` projection; this is the single place
 * that does it, so the two pages don't drift.
 */
import type { CourseCardData } from "@/features/course-site/course-card";
import { type OutlineSummary, deriveOutlineSummary } from "@/features/player/outline-core";
import type { EnrolledCourse } from "./enrolled-course";
import { isEnrollmentExpired } from "./enrollment-expiry";

/**
 * Maps an enrolled course to the exact `course` prop `<CourseCard>` expects.
 *
 * `summary` is optional: pass a precomputed `OutlineSummary` when the caller
 * already derived one (e.g. also needed for stats/hero) to avoid
 * recomputing it here. When omitted, it is derived from `course.outline`.
 *
 * Fix 1 — an expired enrollment drops the progress affordance entirely (no
 * `progress` field) so the card renders its greyed "Expired" treatment
 * instead of a live Continue/progress bar.
 */
export function buildCourseCardProps(
  course: EnrolledCourse,
  summary?: OutlineSummary,
): CourseCardData {
  const { completedCount, total } = summary ?? deriveOutlineSummary(course.outline);
  const isExpired = isEnrollmentExpired(course.expiresAt);

  return {
    slug: course.outline.slug,
    title: course.outline.title,
    description: course.outline.description,
    thumbnailUrl: course.thumbnailUrl,
    isExpired,
    ...(isExpired ? {} : { progress: { completedCount, total } }),
  };
}
