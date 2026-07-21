import type { Metadata } from "next";
import Link from "next/link";

import { requireSession } from "@/features/auth/session-guard.server";
import { getViewerRole } from "@/features/admin/viewer-role.server";
import { deriveAccountView } from "@/features/account/account-core";
import { accountLeaseStore } from "@/features/account/stores";
import { AccountSummary } from "@/features/account/account-summary";
import { SignOutButton } from "@/features/account/sign-out-button";
import { PageTitle } from "@/shared/ui/page-title";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// /account — the viewer's own record: identity, role, member-since, playback
// lease. Read-only by decision; the only actions are the two below, and both
// leave the page. The change-password FORM lives on its own route, so there
// is still a single implementation of that feature.
//
// The composite is AccountSummary, locked to "identity leads" by a human pick
// on the (now retired) kit/account board — see DESIGN.md's decisions log.
//
// Three reads, three sources, on purpose:
//   - `user` (name, email, createdAt) comes from the session. Better Auth's
//     user carries NO role, so the session cannot answer "what am I".
//   - `role` comes from Prisma per Arch-1 (authoritative, read fresh).
//     getViewerRole is cache()-wrapped and the (app) layout already called it
//     this request, so this is a dedupe hit, not a second round trip.
//   - `lease` comes from a single-user read.
export const metadata: Metadata = {
  title: "บัญชีผู้ใช้",
};

export default async function AccountPage() {
  const { user } = await requireSession();

  const [role, lease] = await Promise.all([
    getViewerRole(user.id),
    accountLeaseStore.read(user.id),
  ]);

  const view = deriveAccountView(
    {
      name: user.name,
      email: user.email,
      // getViewerRole returns null only when the user row is gone -- which
      // requireSession has just ruled out (a session FK-references its user,
      // and Better Auth cascade-deletes sessions with it), so this is
      // unreachable in practice. Floor it at the least-privileged role rather
      // than crash the viewer's own account page: `student` is both the
      // schema default and the safe lie, since nothing here is gated on it.
      role: role ?? "student",
      createdAt: user.createdAt,
      lease,
    },
    // Real clock: lease active/idle is a live fact here, unlike the board's
    // frozen fixture instant. Injected, never read inside the pure core.
    new Date(),
  );

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8">
        <PageTitle>บัญชีผู้ใช้</PageTitle>
      </div>

      <AccountSummary view={view} />

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link
          href="/account/change-password"
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          เปลี่ยนรหัสผ่าน
        </Link>
        <SignOutButton />
      </div>
    </main>
  );
}
