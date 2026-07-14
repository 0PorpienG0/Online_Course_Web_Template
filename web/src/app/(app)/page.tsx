import { courseStore } from "@/features/admin/stores";
import { getViewerRole } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";
import { CourseCard } from "@/features/course-site/course-card";
import { buildCourseCardProps } from "@/features/dashboard/course-card-props";
import { DashboardEmptyState } from "@/features/dashboard/dashboard-empty-state";
import { DashboardHero } from "@/features/dashboard/dashboard-hero";
import { aggregateDashboardStats, pickMostRecentCourse, sortCoursesByActivity } from "@/features/dashboard/enrolled-course";
import { isEnrollmentExpired } from "@/features/dashboard/enrollment-expiry";
import { getMyCourses } from "@/features/dashboard/get-my-courses";
import { StatStrip } from "@/features/dashboard/stat-strip";
import { TaughtCoursesSection } from "@/features/dashboard/taught-courses-section";
import { deriveContinueAction, deriveOutlineSummary } from "@/features/player/outline-core";

// T5 — the gated `/` route as the learner dashboard: a continue-learning
// hero for the most-recently-active course, an activity-ordered grid of
// every enrolled course with progress, and a light stat strip. Zero
// enrollments render a closed-app empty state instead (no browse/marketing
// link — access here is admin-assigned, not self-serve).
//
// The layout already gates this route group behind a session; this call is
// belt-and-suspenders (cache()-deduped, so it's free) and gives us a typed
// `user` for the data loaders below, mirroring the idiom in
// src/app/(app)/courses/[slug]/page.tsx.
export default async function Home() {
  const { user } = await requireSession();

  const courses = await getMyCourses(user.id);

  const role = await getViewerRole(user.id);
  const isStaff = role === "admin" || role === "teacher";
  const taught = isStaff ? await courseStore.listOwnedBy(user.id) : [];

  if (courses.length === 0) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <DashboardEmptyState isStaff={isStaff} />
        <TaughtCoursesSection courses={taught} />
      </main>
    );
  }

  const ordered = sortCoursesByActivity(courses);

  // Compute each course's outline summary once and thread it through the
  // hero, grid, and stats below instead of re-deriving it three times.
  const withSummary = ordered.map((course) => ({
    course,
    summary: deriveOutlineSummary(course.outline),
  }));

  // Fix 1 — an expired enrollment is never the "Continue" hero target; it
  // stays visible in the grid below as a greyed, renew-only card instead.
  const activeOrdered = ordered.filter(
    (course) => !isEnrollmentExpired(course.expiresAt),
  );
  const heroCourse =
    pickMostRecentCourse(activeOrdered) ?? activeOrdered[0] ?? ordered[0];
  const heroSummary =
    withSummary.find((entry) => entry.course === heroCourse)?.summary ??
    deriveOutlineSummary(heroCourse.outline);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
      <DashboardHero
        course={{
          title: heroCourse.outline.title,
          slug: heroCourse.outline.slug,
          thumbnailUrl: heroCourse.thumbnailUrl,
        }}
        summary={heroSummary}
        action={deriveContinueAction(heroCourse.outline)}
      />

      <section className="mt-10">
        <h2 className="mb-6 text-2xl font-semibold tracking-tight">Your courses</h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {withSummary.map(({ course, summary }) => (
            <CourseCard
              key={course.outline.slug}
              course={buildCourseCardProps(course, summary)}
            />
          ))}
        </div>
      </section>

      <TaughtCoursesSection courses={taught} />

      <div className="mt-10">
        <StatStrip {...aggregateDashboardStats(withSummary.map((entry) => entry.summary))} />
      </div>
    </main>
  );
}
