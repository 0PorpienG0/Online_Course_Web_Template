import { redirect } from "next/navigation";

import { resolveAdminAccess } from "@/features/admin/admin-access-core";
import { getViewerRole } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";

// Branch B (T8) — route-guard layout for the whole /admin subtree (Arch-2).
// Two-way gate on top of requireSession (which already handles the
// logged-out case with a bare /login redirect, no returnTo):
//   student / no role   -> /courses (nothing to see here)
//   teacher / admin     -> render children
//
// The redesigned /admin hub (admin-dashboard.tsx) renders adminSurfacesForRole
// itself as its quick-actions strip, and the app shell's AppSidebar carries
// the single "Admin" entry point — so this layout no longer needs its own
// nav header, only the guard.
//
// The real security boundary is authorizeAdminAction (capabilities.ts),
// enforced per-mutation on every admin server action — this layout does not
// replace it, and no Next middleware/proxy auth is added here (see Arch-2).

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireSession();
  const role = await getViewerRole(user.id);
  const decision = resolveAdminAccess({ authenticated: true, role });

  if (decision === "deny") redirect("/courses");

  // Wrapper convention (visual-only; no guard logic here) mirrors every
  // other already-redesigned page shell in (app)/**: `mx-auto w-full
  // max-w-{N}xl flex-1 px-4 py-12 sm:px-6` (see `/`, `/account`,
  // `/courses/[slug]`, `kit/admin-courses`, `kit/course-editor`). max-w-6xl
  // matches the dashboard hub and the redesigned admin-workbench kit pages —
  // the closest Tailwind step to DESIGN.md's 1120px max content width — and
  // is wide enough that admin/page.tsx's unwrapped AdminDashboard (this
  // layout is its only wrapper) gets the same canvas as its wide two-column
  // panel grid needs. Narrower admin subpages (courses, enroll, register,
  // revoke, leases) keep their own inner max-w-{2xl..5xl} <section>, so
  // widening this outer wrapper doesn't change their rendered width. py-8 ->
  // py-12 aligns the vertical rhythm with every sibling shell instead of
  // being the one outlier at py-8.
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6">
      {children}
    </main>
  );
}
