import { redirect } from "next/navigation";

import { resolveAdminAccess } from "@/features/admin/admin-access-core";
import { roleStore } from "@/features/admin/stores";
import { sessionGuard } from "@/features/auth/session-guard.server";
import { AppSidebar } from "@/features/sidebar/app-sidebar";

// T2 — authoritative auth gate for the shell pages (dashboard home, "My
// Courses" index, and future sidebar-owning routes). Bare /login (no
// returnTo): a server layout can't read the child pathname, and these are
// home-ish landing spots, not deep content links. Content pages that need a
// returnTo (courses/[slug], watch/[lessonId]) keep their own page-level
// guards and stay OUTSIDE this group — do not move them here.
//
// T3 — adds the collapsible left sidebar. Role can't be resolved on the
// client, so it's resolved here (same roleStore + resolveAdminAccess idiom
// as admin/layout.tsx) and passed down as a plain boolean prop.

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const guard = await sessionGuard();
  if (!guard.ok) redirect("/login");

  const role = await roleStore.getUserRole(guard.user.id);
  const isStaff = resolveAdminAccess({ authenticated: true, role }) === "allow";

  return (
    <div className="flex min-h-full flex-1">
      <AppSidebar isStaff={isStaff} />
      <div className="flex min-h-full flex-1 flex-col">{children}</div>
    </div>
  );
}
