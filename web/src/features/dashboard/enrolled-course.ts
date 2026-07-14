/**
 * Pure dashboard data shape and derivations for the learner's enrolled courses.
 *
 * No Prisma, no I/O, no React, no server-only imports. Reuses the shared
 * outline types/derivations from src/features/player/outline-core.ts; this
 * module only adds enrollment-level shape and cross-course aggregation.
 */
import {
  type CourseOutline,
  type OutlineSummary,
  deriveOutlineSummary,
  flattenLessons,
} from "@/features/player/outline-core";

export interface EnrolledCourse {
  outline: CourseOutline;
  thumbnailUrl: string | null;
  enrolledAt: Date; // enrollment.createdAt — fallback ordering / tie-break
  expiresAt: Date | null; // enrollment.expiresAt — null is lifetime access
}

/**
 * The most recent `progress.updatedAt` across every lesson in the outline, or
 * `null` when no lesson has been started.
 */
export function deriveLastActivity(outline: CourseOutline): Date | null {
  const lessons = flattenLessons(outline);

  let latest: Date | null = null;
  for (const lesson of lessons) {
    const { updatedAt } = lesson.progress;
    if (updatedAt === null) {
      continue;
    }
    if (latest === null || updatedAt.getTime() > latest.getTime()) {
      latest = updatedAt;
    }
  }

  return latest;
}

/**
 * The course with the most recent activity, considering only courses that
 * have any activity at all. `null` when the list is empty or no course has
 * been started.
 *
 * Tie-break: when two courses share the exact same latest-activity
 * timestamp, the one appearing EARLIER in the input array wins (first
 * occurrence of the max), mirroring outline-core's own
 * earliest-flattened-order tie-break for `continueLessonId`.
 */
export function pickMostRecentCourse(
  courses: EnrolledCourse[],
): EnrolledCourse | null {
  let best: EnrolledCourse | null = null;
  let bestActivity: number | null = null;

  for (const course of courses) {
    const activity = deriveLastActivity(course.outline);
    if (activity === null) {
      continue;
    }
    const timestamp = activity.getTime();
    if (bestActivity === null || timestamp > bestActivity) {
      bestActivity = timestamp;
      best = course;
    }
  }

  return best;
}

/**
 * Returns a NEW array of courses ordered by last activity, descending.
 * Courses with no activity (never started) sort LAST, ordered among
 * themselves by `enrolledAt` descending (newest enrollment first).
 *
 * Tie-break: equal timestamps (either equal activity among active courses,
 * or equal enrolledAt among never-started courses) preserve the courses'
 * relative order from the input array — `Array.prototype.sort` is a stable
 * sort, and the comparator below returns 0 for equal timestamps, so ties
 * keep their original relative position.
 */
export function sortCoursesByActivity(
  courses: EnrolledCourse[],
): EnrolledCourse[] {
  const decorated = courses.map((course) => ({
    course,
    activity: deriveLastActivity(course.outline),
  }));

  decorated.sort((a, b) => {
    if (a.activity !== null && b.activity !== null) {
      return b.activity.getTime() - a.activity.getTime();
    }
    if (a.activity !== null) {
      return -1; // a has activity, b does not -> a first
    }
    if (b.activity !== null) {
      return 1; // b has activity, a does not -> b first
    }
    // Both never started -> newest enrollment first.
    return b.course.enrolledAt.getTime() - a.course.enrolledAt.getTime();
  });

  return decorated.map((entry) => entry.course);
}

export interface DashboardStats {
  coursesInProgress: number;
  coursesCompleted: number;
  lessonsCompleted: number;
}

/**
 * Aggregates dashboard-level counters from precomputed per-course summaries.
 *
 * Takes `OutlineSummary[]` directly (rather than `EnrolledCourse[]`) so
 * callers that already derived a summary per course (e.g. to also build
 * card props or a hero) don't pay for `deriveOutlineSummary` twice.
 *
 * - "completed": the course has at least one lesson and every lesson is
 *   completed (`total > 0 && completedCount === total`).
 * - "in progress": at least one lesson has been started or completed
 *   (`continueLessonId !== null`), but the course is not fully completed.
 * - `lessonsCompleted`: sum of `completedCount` across all courses.
 */
export function aggregateDashboardStats(
  summaries: OutlineSummary[],
): DashboardStats {
  let coursesInProgress = 0;
  let coursesCompleted = 0;
  let lessonsCompleted = 0;

  for (const summary of summaries) {
    lessonsCompleted += summary.completedCount;

    const isCompleted = summary.total > 0 && summary.completedCount === summary.total;
    const hasStarted = summary.continueLessonId !== null;

    if (isCompleted) {
      coursesCompleted += 1;
    } else if (hasStarted) {
      coursesInProgress += 1;
    }
  }

  return { coursesInProgress, coursesCompleted, lessonsCompleted };
}

/**
 * Aggregates dashboard-level counters across all enrolled courses, reusing
 * `deriveOutlineSummary` per course. Thin wrapper over
 * `aggregateDashboardStats` for callers that don't already have summaries
 * computed.
 */
export function deriveDashboardStats(
  courses: EnrolledCourse[],
): DashboardStats {
  return aggregateDashboardStats(
    courses.map((course) => deriveOutlineSummary(course.outline)),
  );
}
