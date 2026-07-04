import Link from "next/link";

import { adminSurfacesForRole } from "@/features/admin/admin-surfaces";
import { roleStore } from "@/features/admin/stores";
import { requireSession } from "@/features/auth/session-guard.server";

// T3 — /admin hub. The layout already bounces non-staff before this page ever
// renders, so we can assume an authenticated staff user here; we still derive
// the role and filter surfaces independently (defense in depth — a student
// render would yield an empty grid, never a leaked surface). requireSession()
// is cache()-wrapped so the session lookup is shared with the layout; the role
// read is a separate cheap query. adminSurfacesForRole is the single source of
// truth shared with the header nav (layout.tsx).
export default async function AdminHubPage() {
  const { user } = await requireSession();
  const role = await roleStore.getUserRole(user.id);
  const surfaces = adminSurfacesForRole(role);

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Admin</h1>
        <p className="text-muted-foreground">
          Manage learners and course access.
        </p>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        {surfaces.map((surface) => (
          <Link
            key={surface.href}
            href={surface.href}
            className="group flex flex-col gap-1.5 rounded-xl border border-border bg-background p-5 shadow-sm transition-shadow hover:shadow-md"
          >
            <h2 className="font-semibold tracking-tight transition-colors group-hover:text-primary">
              {surface.label}
            </h2>
            <p className="text-sm text-muted-foreground">
              {surface.description}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
