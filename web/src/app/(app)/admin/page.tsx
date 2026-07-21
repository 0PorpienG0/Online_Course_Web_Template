import { adminSurfacesForRole } from "@/features/admin/admin-surfaces";
import { AdminDashboard } from "@/features/admin/dashboard/admin-dashboard";
import { getDashboardSnapshot } from "@/features/admin/dashboard/dashboard-data";
import { getViewerRole } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";

// /admin — role-scoped data dashboard + hub (redesign 2026-07-17; supersedes
// the static link grid). The layout already bounces non-staff before this
// page renders; we still derive the role independently (defense in depth — a
// student's scope matches no course, so every lane renders empty, never a
// leaked row). requireSession() and getViewerRole() are cache()-wrapped, so
// the lookups are shared with the layout. adminSurfacesForRole stays the
// single source of truth for the quick-actions hub strip, and the snapshot's
// data scoping is derived from the same capability gate (decision 1a).
export default async function AdminHubPage() {
  const { user } = await requireSession();
  const role = await getViewerRole(user.id);
  const surfaces = adminSurfacesForRole(role);
  const now = new Date();
  const snapshot = await getDashboardSnapshot(user.id, { now });

  return <AdminDashboard snapshot={snapshot} surfaces={surfaces} now={now} />;
}
