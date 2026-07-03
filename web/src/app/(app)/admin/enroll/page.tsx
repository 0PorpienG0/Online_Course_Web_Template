import { courseStore } from "@/features/admin/stores";
import { EnrollForm } from "@/features/admin/ui/enroll-form";

// T9 — admin enroll surface. The /admin layout (T8) already bounces non-staff;
// the per-mutation gate inside enrollStudentsAction (T5) is the real boundary
// (and scopes teachers to their own courses). This page just loads the course
// options and renders the form.
export default async function AdminEnrollPage() {
  const courses = await courseStore.listForSelect();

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
      <EnrollForm courses={courses} />
    </section>
  );
}
