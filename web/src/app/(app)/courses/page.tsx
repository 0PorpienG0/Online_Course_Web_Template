import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { resolveAdminAccess } from "@/features/admin/admin-access-core";
import { roleStore } from "@/features/admin/stores";
import { sessionGuard } from "@/features/auth/session-guard.server";
import { CourseCard } from "@/features/course-site/course-card";
import { DashboardEmptyState } from "@/features/dashboard/dashboard-empty-state";
import { sortCoursesByActivity } from "@/features/dashboard/enrolled-course";
import { getMyCourses } from "@/features/dashboard/get-my-courses";
import { deriveOutlineSummary } from "@/features/player/outline-core";

export const metadata: Metadata = {
  title: "My Courses",
};

// T7 — closed-app pivot: `/courses` is no longer a public catalog. It is
// "My Courses", an enrolled-only library of the current user's courses as a
// progress-aware CourseCard grid. Access is admin-assigned, not self-serve,
// so there is no browse/catalog affordance here — zero enrollments render
// the same closed-app empty state as the dashboard.
//
// The layout already gates this route group behind a session; this guard is
// defensive and gives us a typed `guard.user` for the data loader below,
// mirroring the idiom in src/app/(app)/page.tsx.
export default async function CoursesPage() {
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

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">My Courses</h1>
        <p className="text-muted-foreground">Pick up where you left off.</p>
      </div>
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
    </main>
  );
}
