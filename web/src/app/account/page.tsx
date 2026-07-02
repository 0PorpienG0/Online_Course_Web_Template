import { redirect } from "next/navigation";

import { sessionGuard } from "@/features/auth/session-guard.server";
import { ChangePasswordForm } from "@/features/auth/change-password-form";

// T9 — /account is not under /admin, so it needs its own logged-in gate
// (Q3): anyone signed in may change their own password, no role required.
export default async function AccountPage() {
  const guard = await sessionGuard();
  if (!guard.ok) redirect("/login?returnTo=/account");

  return (
    <section className="mx-auto w-full max-w-md px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Account</h1>
        <p className="text-muted-foreground">Change your password.</p>
      </div>
      <ChangePasswordForm />
    </section>
  );
}
