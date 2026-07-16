import type { Metadata } from "next";

import { resolveIsStaff } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";
import { CourseCard } from "@/features/course-site/course-card";
import { deriveDashboardCourseView } from "@/features/dashboard/dashboard-course-view";
import { DashboardEmptyState } from "@/features/dashboard/dashboard-empty-state";
import { sortCoursesByActivity } from "@/features/dashboard/enrolled-course";
import { getMyCourses } from "@/features/dashboard/get-my-courses";
import { PageTitle } from "@/shared/ui/page-title";

export const metadata: Metadata = {
  title: "My Courses",
};

// T7 — closed-app pivot: `/courses` is no longer a public catalog. It is
// "My Courses", an enrolled-only library of the current user's courses as a
// progress-aware CourseCard grid. Access is admin-assigned, not self-serve,
// so there is no browse/catalog affordance here — zero enrollments render
// the same closed-app empty state as the dashboard.
//
// The layout already gates this route group behind a session; this call is
// belt-and-suspenders (cache()-deduped, so it's free) and gives us a typed
// `user` for the data loader below, mirroring the idiom in
// src/app/(app)/page.tsx.
export default async function CoursesPage() {
  const { user } = await requireSession();

  const courses = await getMyCourses(user.id);

  if (courses.length === 0) {
    const isStaff = await resolveIsStaff(user.id);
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
        <PageTitle>My Courses</PageTitle>
        <p className="text-muted-foreground">Pick up where you left off.</p>
      </div>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {ordered.map((course) => (
          <CourseCard key={course.outline.slug} view={deriveDashboardCourseView(course)} />
        ))}
      </div>
    </main>
  );
}
