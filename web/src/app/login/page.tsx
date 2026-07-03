import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthForm } from "@/features/auth/auth-form";
import { sessionGuard } from "@/features/auth/session-guard.server";

export const metadata: Metadata = {
  title: "Sign in — Online Course Platform",
};

// Sign-in route — the one page in the app that isn't behind requireSession
// (it can't be: that would redirect /login -> /login). Instead it bounces
// the other way: an already-authenticated visitor is sent to "/" rather than
// shown the sign-in form. No more returnTo — this is a fully-closed app with
// no deep-link-back requirement, so a successful sign-in always lands on "/".
export default async function LoginPage() {
  const guard = await sessionGuard();
  if (guard.ok) {
    redirect("/");
  }

  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <AuthForm />
    </main>
  );
}
