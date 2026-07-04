import type { Metadata } from "next";
import Link from "next/link";

import { requireSession } from "@/features/auth/session-guard.server";
import { SignOutButton } from "@/features/account/sign-out-button";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// T8 — profile view for /account: name, email, a link to the change-password
// page, and a Sign out button. The change-password form itself lives on its
// own route (/account/change-password) — this page only links to it, so
// there is still a single implementation of that feature.
export const metadata: Metadata = {
  title: "Account",
};

export default async function AccountPage() {
  const { user } = await requireSession();

  const { name, email } = user;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Account</h1>
      </div>

      <div className="rounded-xl border border-border bg-background p-6">
        <dl className="space-y-4">
          <div>
            <dt className="text-sm text-muted-foreground">Name</dt>
            <dd className="text-base font-medium">{name}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Email</dt>
            <dd className="text-base font-medium">{email}</dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href="/account/change-password"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Change password
          </Link>
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
