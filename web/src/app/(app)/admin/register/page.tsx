import { listEnrollableCoursesAction } from "@/features/admin/enrollable-courses";
import { RegisterForm } from "@/features/admin/ui/register-form";
import { PageTitle } from "@/shared/ui/page-title";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";

// T5 — admin register surface. The /admin layout already bounces non-staff;
// the per-mutation gate inside registerStudentAction (T4) is the real
// boundary (admin-only). ST-4/D1 — also loads the actor-scoped enrollable
// course list (mirrors admin/enroll/page.tsx) so RegisterForm can offer an
// inline "enroll into a course" step right after account creation.
//
// Redesign: shared PageTitle + Thai copy from the frozen ADMIN_COPY glossary
// (decision 6a). The inner max-w-2xl <section> is unchanged — it's the
// convention every narrower admin subpage keeps under the shared max-w-6xl
// AdminLayout wrapper (see admin/layout.tsx).
export default async function AdminRegisterPage() {
  const courses = await listEnrollableCoursesAction();
  const { title, subtitle } = ADMIN_COPY.pages.register;

  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <PageTitle>{title}</PageTitle>
        <p className="text-muted-foreground">{subtitle}</p>
      </div>
      <RegisterForm courses={courses} />
    </section>
  );
}
