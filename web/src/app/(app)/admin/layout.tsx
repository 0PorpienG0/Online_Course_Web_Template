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

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      {children}
    </main>
  );
}
