import Link from "next/link";
import { redirect } from "next/navigation";

import { resolveAdminAccess } from "@/features/admin/admin-access-core";
import { roleStore } from "@/features/admin/stores";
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
  const role = await roleStore.getUserRole(user.id);
  const decision = resolveAdminAccess({ authenticated: true, role });

  if (decision === "deny") redirect("/courses");

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-6 px-4 py-4 sm:px-6">
          <span className="text-sm font-semibold tracking-tight">Admin</span>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <Link
              href="/admin/enroll"
              className="transition-colors hover:text-foreground"
            >
              Enroll
            </Link>
            <Link
              href="/admin/register"
              className="transition-colors hover:text-foreground"
            >
              Register
            </Link>
            <Link
              href="/admin/revoke"
              className="transition-colors hover:text-foreground"
            >
              Revoke
            </Link>
            <Link
              href="/admin/leases"
              className="transition-colors hover:text-foreground"
            >
              Leases
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}
