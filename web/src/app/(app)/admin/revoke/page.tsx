import { RevokeForm } from "@/features/admin/ui/revoke-form";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";
import { PageTitle } from "@/shared/ui/page-title";

// T7 — admin user-first revoke surface. The /admin layout already bounces
// non-staff; the per-mutation gate inside revokeEnrollmentAction (and the
// read-side scoping in listEnrollmentsForUserAction) is the real boundary
// (admin sees all courses, teacher only their own). This page has no data to
// load up front — search is entirely client-driven.
//
// Redesign (Thai-first, frozen glossary ADMIN_COPY.pages.revoke): PageTitle
// replaces the hand-rolled h1.
export default function AdminRevokePage() {
  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <PageTitle>{ADMIN_COPY.pages.revoke.title}</PageTitle>
        <p className="text-muted-foreground">{ADMIN_COPY.pages.revoke.subtitle}</p>
      </div>
      <RevokeForm />
    </section>
  );
}
