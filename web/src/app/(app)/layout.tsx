import { resolveAdminAccess } from "@/features/admin/admin-access-core";
import { roleStore } from "@/features/admin/stores";
import { requireSession } from "@/features/auth/session-guard.server";
import { AppSidebar } from "@/features/sidebar/app-sidebar";

// This layout now gates the whole (app) group: requireSession() redirects a
// logged-out visitor straight to bare /login (no returnTo — the app is fully
// closed, there is no deep-link-back requirement). Every page in this group
// is therefore auth-gated by construction, on top of whatever per-page gate
// it does itself (e.g. requireSession() again for a typed user, or a
// stacked enrollment/role check). That per-page call is not wasted work —
// requireSession is wrapped in React's cache(), so the layout and the page
// share a single session lookup for the request.
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireSession();
  const isStaff =
    resolveAdminAccess({
      authenticated: true,
      role: await roleStore.getUserRole(user.id),
    }) === "allow";

  return (
    <div className="flex min-h-full flex-1">
      <AppSidebar isStaff={isStaff} />
      <div className="flex min-h-full flex-1 flex-col">{children}</div>
    </div>
  );
}
