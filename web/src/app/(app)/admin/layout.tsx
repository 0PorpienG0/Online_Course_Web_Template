import Link from "next/link";
import { redirect } from "next/navigation";

import { resolveAdminAccess } from "@/features/admin/admin-access-core";
import { adminSurfacesForRole } from "@/features/admin/admin-surfaces";
import { getViewerRole } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";

// Branch B (T8) — route-guard layout for the whole /admin subtree (Arch-2).
// Two-way gate on top of requireSession (which already handles the
// logged-out case with a bare /login redirect, no returnTo):
//   student / no role   -> /courses (nothing to see here)
//   teacher / admin     -> render the admin shell + children
//
// This is UI-only: it hides the admin nav from people who can't use it. The
// real security boundary is authorizeAdminAction (capabilities.ts), enforced
// per-mutation on every admin server action — this layout does not replace
// it, and no Next middleware/proxy auth is added here (see Arch-2).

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
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-6 px-4 py-4 sm:px-6">
          <Link
            href="/admin"
            className="text-sm font-semibold tracking-tight"
          >
            Admin
          </Link>
          <nav className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
            {adminSurfacesForRole(role).map((surface) => (
              <Link
                key={surface.href}
                href={surface.href}
                className="py-2 transition-colors hover:text-foreground"
              >
                {surface.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}
