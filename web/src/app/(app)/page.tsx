import { redirect } from "next/navigation";

import { resolveAdminAccess } from "@/features/admin/admin-access-core";
import { roleStore } from "@/features/admin/stores";
import { sessionGuard } from "@/features/auth/session-guard.server";
import { CourseCard } from "@/features/course-site/course-card";
import { DashboardEmptyState } from "@/features/dashboard/dashboard-empty-state";
import { DashboardHero } from "@/features/dashboard/dashboard-hero";
import { deriveDashboardStats, pickMostRecentCourse, sortCoursesByActivity } from "@/features/dashboard/enrolled-course";
import { getMyCourses } from "@/features/dashboard/get-my-courses";
import { StatStrip } from "@/features/dashboard/stat-strip";
import { deriveContinueAction, deriveOutlineSummary } from "@/features/player/outline-core";

// T5 — the gated `/` route as the learner dashboard: a continue-learning
// hero for the most-recently-active course, an activity-ordered grid of
// every enrolled course with progress, and a light stat strip. Zero
// enrollments render a closed-app empty state instead (no browse/marketing
// link — access here is admin-assigned, not self-serve).
//
// The layout already gates this route group behind a session; this guard is
// defensive and gives us a typed `guard.user` for the data loaders below,
// mirroring the idiom in src/app/courses/[slug]/page.tsx.
export default async function Home() {
  const guard = await sessionGuard();
  if (!guard.ok) {
    redirect("/login");
  }

  const courses = await getMyCourses(guard.user.id);

  if (courses.length === 0) {
    const role = await roleStore.getUserRole(guard.user.id);
    const isStaff = resolveAdminAccess({ authenticated: true, role }) === "allow";
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <DashboardEmptyState isStaff={isStaff} />
      </main>
    );
  }

  const ordered = sortCoursesByActivity(courses);
  const heroCourse = pickMostRecentCourse(courses) ?? ordered[0];

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
      <DashboardHero
        course={{
          title: heroCourse.outline.title,
          slug: heroCourse.outline.slug,
          thumbnailUrl: heroCourse.thumbnailUrl,
        }}
        summary={deriveOutlineSummary(heroCourse.outline)}
        action={deriveContinueAction(heroCourse.outline)}
      />

      <section className="mt-10">
        <h2 className="mb-6 text-2xl font-semibold tracking-tight">Your courses</h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {ordered.map((course) => {
            const summary = deriveOutlineSummary(course.outline);
            return (
              <CourseCard
                key={course.outline.slug}
                course={{
                  slug: course.outline.slug,
                  title: course.outline.title,
                  description: course.outline.description,
                  thumbnailUrl: course.thumbnailUrl,
                  progress: { completedCount: summary.completedCount, total: summary.total },
                }}
              />
            );
          })}
        </div>
      </section>

      <div className="mt-10">
        <StatStrip {...deriveDashboardStats(courses)} />
      </div>
    </main>
  );
}
