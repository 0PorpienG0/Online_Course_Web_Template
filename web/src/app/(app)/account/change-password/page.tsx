import type { Metadata } from "next";
import Link from "next/link";

import { requireSession } from "@/features/auth/session-guard.server";
import { ChangePasswordForm } from "@/features/auth/change-password-form";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// Change-password lives on its own page under /account (linked from the
// profile view), not inline on /account. Anyone signed in may change their
// own password — no role required; the (app) layout already gates this
// route, and this defensive guard mirrors the group idiom.
export const metadata: Metadata = {
  title: "Change password",
};

export default async function ChangePasswordPage() {
  await requireSession();

  return (
    <main className="mx-auto w-full max-w-md px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <Link
          href="/account"
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "-ml-2 mb-2",
          )}
        >
          ← Account
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">
          Change password
        </h1>
        <p className="text-muted-foreground">
          Update the password you use to sign in.
        </p>
      </div>

      <ChangePasswordForm />
    </main>
  );
}
