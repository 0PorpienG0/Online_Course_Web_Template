import { BookOpen } from "lucide-react";

import { listEnrollableCoursesAction } from "@/features/admin/enrollable-courses";
import { EnrollForm } from "@/features/admin/ui/enroll-form";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageTitle } from "@/shared/ui/page-title";

// T9 — admin enroll surface. The /admin layout (T8) already bounces non-staff;
// the per-mutation gate inside enrollStudentsAction (T5) is the real boundary
// (and scopes teachers to their own courses). T2 — this page loads an
// ACTOR-SCOPED course list via listEnrollableCoursesAction (admin → all,
// teacher → owned only), so a teacher never sees courses they can't enroll
// into. That list is a UI convenience filter only; enroll-core.ts's
// authorizeAdminAction gate on the actual mutation remains the real boundary.
//
// Redesign (Thai-first, frozen glossary ADMIN_COPY.pages.enroll): PageTitle
// replaces the hand-rolled h1, and the shared EmptyState replaces the
// hand-rolled "no courses" box.
export default async function AdminEnrollPage() {
  const courses = await listEnrollableCoursesAction();

  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <PageTitle>{ADMIN_COPY.pages.enroll.title}</PageTitle>
        <p className="text-muted-foreground">{ADMIN_COPY.pages.enroll.subtitle}</p>
      </div>
      {courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={ADMIN_COPY.pages.enroll.emptyCourses.title}
          description={ADMIN_COPY.pages.enroll.emptyCourses.description}
        />
      ) : (
        <EnrollForm courses={courses} />
      )}
    </section>
  );
}
