import { redirect } from "next/navigation";

import { sessionGuard } from "@/features/auth/session-guard.server";
import { leaseListStore } from "@/features/admin/stores";
import { getViewerRole } from "@/features/admin/viewer-role.server";
import { LeaseList } from "@/features/admin/ui/lease-list";
import { PageTitle } from "@/shared/ui/page-title";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";

// T10 — force-release admin surface. The /admin layout (T8) already bounces
// non-staff, but force-release is ADMIN-ONLY (a teacher must not be able to
// clear another learner's concurrency lease), so this page re-reads the role
// and bounces teachers to the enroll surface. The real boundary remains the
// admin-only gate inside forceReleaseAction; this is defence-in-depth + UX.
//
// Redesign: shared PageTitle + Thai copy from the frozen ADMIN_COPY glossary
// (decision 6a). The inner max-w-3xl <section> is unchanged — it's the
// convention every narrower admin subpage keeps under the shared max-w-6xl
// AdminLayout wrapper (see admin/layout.tsx).
export default async function AdminLeasesPage() {
  const guard = await sessionGuard();
  const role = guard.ok ? await getViewerRole(guard.user.id) : null;
  if (role !== "admin") redirect("/admin/enroll");

  const leases = await leaseListStore.list();
  const { title, subtitle } = ADMIN_COPY.pages.leases;

  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <PageTitle>{title}</PageTitle>
        <p className="text-muted-foreground">{subtitle}</p>
      </div>
      <LeaseList leases={leases} />
    </section>
  );
}
