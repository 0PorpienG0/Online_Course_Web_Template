import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { sessionGuard } from "@/features/auth/session-guard.server";
import { SignOutButton } from "@/features/account/sign-out-button";

// T8 — minimal profile view for /account: name, email, and a Sign out
// button. Nothing else. Change-password / profile editing is owned by the
// admin-provisioning plan (see memory: "Admin provisioning grilled
// decisions") — do NOT add that logic here; it would be a second
// implementation of the same feature.
export const metadata: Metadata = {
  title: "Account",
};

export default async function AccountPage() {
  const guard = await sessionGuard();
  if (!guard.ok) {
    redirect("/login");
  }

  const { name, email } = guard.user;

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

        <div className="mt-6">
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
