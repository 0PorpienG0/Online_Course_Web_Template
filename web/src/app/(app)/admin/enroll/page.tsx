import { listEnrollableCoursesAction } from "@/features/admin/enrollable-courses";
import { EnrollForm } from "@/features/admin/ui/enroll-form";

// T9 — admin enroll surface. The /admin layout (T8) already bounces non-staff;
// the per-mutation gate inside enrollStudentsAction (T5) is the real boundary
// (and scopes teachers to their own courses). T2 — this page now loads an
// ACTOR-SCOPED course list via listEnrollableCoursesAction (admin → all,
// teacher → owned only), so a teacher never sees courses they can't enroll
// into. That list is a UI convenience filter only; enroll-core.ts's
// authorizeAdminAction gate on the actual mutation remains the real boundary.
export default async function AdminEnrollPage() {
  const courses = await listEnrollableCoursesAction();

  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">
          Enroll students
        </h1>
        <p className="text-muted-foreground">
          Grant learners access to a course — one at a time or in bulk.
        </p>
      </div>
      {courses.length === 0 ? (
        <div className="mx-auto max-w-md rounded-xl border border-border bg-background p-8 text-center shadow-sm">
          <p className="text-sm text-muted-foreground">
            No courses available to enroll into. You don&apos;t teach any
            courses yet — create a course before enrolling students.
          </p>
        </div>
      ) : (
        <EnrollForm courses={courses} />
      )}
    </section>
  );
}
