import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { sessionGuard } from "@/features/auth/session-guard.server";
import { shouldForcePasswordChange } from "@/features/auth/must-change-password";
import { ChangePasswordForm } from "@/features/auth/change-password-form";

// D4 — forced password-change route. Sibling of /login, OUTSIDE the (app)
// group, and calls the RAW sessionGuard() (not requireSession()) — that gate
// is what redirects a flagged user here in the first place, so using it here
// too would loop. No sidebar/app chrome: this route is a dead end until the
// user changes their password.
export const metadata: Metadata = {
  title: "Set a new password",
};

export default async function MustChangePasswordPage() {
  const guard = await sessionGuard();
  if (!guard.ok) {
    redirect("/login");
  }
  // Not flagged (or already cleared by hooks.after) — don't trap them here.
  if (!shouldForcePasswordChange(guard.user as { mustChangePassword?: boolean | null })) {
    redirect("/");
  }

  return (
    <main className="mx-auto w-full max-w-md px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">
          Set a new password
        </h1>
        <p className="text-muted-foreground">
          You&rsquo;re signed in with a temporary password. Choose a new one
          to continue.
        </p>
      </div>

      <ChangePasswordForm redirectTo="/" />
    </main>
  );
}
