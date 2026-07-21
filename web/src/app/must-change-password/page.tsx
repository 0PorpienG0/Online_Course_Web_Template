import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthCard } from "@/features/auth/auth-card";
import { AuthShell } from "@/features/auth/auth-shell";
import { ChangePasswordForm } from "@/features/auth/change-password-form";
import { shouldForcePasswordChange } from "@/features/auth/must-change-password";
import { sessionGuard } from "@/features/auth/session-guard.server";
import { brand } from "@/shared/brand";

// D4 — forced password-change route. Sibling of /login, OUTSIDE the (app)
// group, and calls the RAW sessionGuard() (not requireSession()) — that gate
// is what redirects a flagged user here in the first place, so using it here
// too would loop. No sidebar/app chrome: this route is a dead end until the
// user changes their password.
//
// The round-2/round-3 auth panel review board (?panel=/?motif=/?frame=
// query-param switches, shared with /login/page.tsx) was rejected wholesale
// by the user and deleted — AuthShell/AuthCard render their single surviving
// composition unconditionally.
export const metadata: Metadata = {
  title: `ตั้งรหัสผ่านใหม่ — ${brand.name}`,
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
    <AuthShell>
      <AuthCard className="max-w-lg">
        <div className="space-y-1.5">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">
            ตั้งรหัสผ่านใหม่
          </h1>
          <p className="text-sm text-muted-foreground">
            คุณกำลังใช้รหัสผ่านชั่วคราว กรุณาตั้งรหัสผ่านใหม่ก่อนเริ่มใช้งาน
          </p>
        </div>

        <ChangePasswordForm redirectTo="/" />
      </AuthCard>
    </AuthShell>
  );
}
