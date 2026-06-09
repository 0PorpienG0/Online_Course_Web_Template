import type { Metadata } from "next";

import { AuthForm } from "@/features/auth/auth-form";
import { safeReturnTo } from "@/features/auth/safe-returnto";

export const metadata: Metadata = {
  title: "Sign in — Online Course Platform",
};

// Sign-in route. Reads an optional `?returnTo=` so a gated page (e.g. /watch/[id])
// can bounce the user here and get them back after login. The target is sanitised
// to a same-origin path before it ever reaches the client (LE-2, safe-returnto).
export default async function LoginPage({
  searchParams,
}: PageProps<"/login">) {
  const { returnTo } = await searchParams;
  const target = safeReturnTo(typeof returnTo === "string" ? returnTo : null);

  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <AuthForm returnTo={target} />
    </main>
  );
}
