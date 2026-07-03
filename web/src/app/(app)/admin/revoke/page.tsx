import { RevokeForm } from "@/features/admin/ui/revoke-form";

// T7 — admin user-first revoke surface. The /admin layout already bounces
// non-staff; the per-mutation gate inside revokeEnrollmentAction (and the
// read-side scoping in listEnrollmentsForUserAction) is the real boundary
// (admin sees all courses, teacher only their own). This page has no data to
// load up front — search is entirely client-driven.
export default function AdminRevokePage() {
  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">
          Revoke access
        </h1>
        <p className="text-muted-foreground">
          Find a student and remove their access to a course.
        </p>
      </div>
      <RevokeForm />
    </section>
  );
}
