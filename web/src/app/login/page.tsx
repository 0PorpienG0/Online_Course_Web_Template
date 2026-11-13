import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthForm } from "@/features/auth/auth-form";
import { AuthShell } from "@/features/auth/auth-shell";
import { sessionGuard } from "@/features/auth/session-guard.server";
import { brand } from "@/shared/brand";

export const metadata: Metadata = {
  title: `เข้าสู่ระบบ — ${brand.name}`,
};

// Sign-in route — the one page in the app that isn't behind requireSession
// (it can't be: that would redirect /login -> /login). Instead it bounces
// the other way: an already-authenticated visitor is sent to "/" rather than
// shown the sign-in form. No more returnTo — this is a fully-closed app with
// no deep-link-back requirement, so a successful sign-in always lands on "/".
//
// The round-2/round-3 auth panel review board (?panel=/?motif=/?frame=
// query-param switches) was rejected wholesale by the user and deleted —
// AuthShell/AuthForm render their single surviving composition unconditionally.
export default async function LoginPage() {
  const guard = await sessionGuard();
  if (guard.ok) {
    redirect("/");
  }

  return (
    <AuthShell>
      <AuthForm />
    </AuthShell>
  );
}
