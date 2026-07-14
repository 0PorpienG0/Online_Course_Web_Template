import { listEnrollableCoursesAction } from "@/features/admin/enrollable-courses";
import { RegisterForm } from "@/features/admin/ui/register-form";

// T5 — admin register surface. The /admin layout already bounces non-staff;
// the per-mutation gate inside registerStudentAction (T4) is the real
// boundary (admin-only). ST-4/D1 — also loads the actor-scoped enrollable
// course list (mirrors admin/enroll/page.tsx) so RegisterForm can offer an
// inline "enroll into a course" step right after account creation.
export default async function AdminRegisterPage() {
  const courses = await listEnrollableCoursesAction();

  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">
          Register a student
        </h1>
        <p className="text-muted-foreground">
          Create a new student account and share the temporary password.
        </p>
      </div>
      <RegisterForm courses={courses} />
    </section>
  );
}
