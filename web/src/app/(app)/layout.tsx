import { getViewerRole, resolveIsStaff } from "@/features/admin/viewer-role.server";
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
  const isStaff = await resolveIsStaff(user.id);
  // Zero extra queries: getViewerRole is cache()d and resolveIsStaff just
  // called it for this same user in this same request, so this reuses that
  // lookup rather than issuing a second one.
  const role = await getViewerRole(user.id);

  return (
    <div className="flex min-h-full flex-1 flex-col sm:flex-row">
      {/* The viewer is resolved HERE, once, and passed down. The sidebar's
          account footer used to re-fetch this same user through a client
          useSession hook — see features/sidebar/viewer.ts. */}
      <AppSidebar isStaff={isStaff} viewer={{ name: user.name, email: user.email, role }} />

      <div className="flex min-h-full flex-1 flex-col">{children}</div>
    </div>
  );
}
