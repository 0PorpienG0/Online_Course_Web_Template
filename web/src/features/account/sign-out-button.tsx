"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { signOut } from "@/features/auth/client";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// T8 — standalone Sign out affordance for the minimal /account page. Mirrors
// the handleSignOut idiom in nav-auth.tsx (sign out, then router.refresh so
// the layout's server session guard re-runs and bounces to /login).
export function SignOutButton() {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  async function handleSignOut() {
    setIsPending(true);
    try {
      await signOut();
      router.refresh();
    } catch {
      // signOut failed (e.g. a network error) — re-enable the button so the
      // user can retry. Caught so a rejected signOut doesn't escape as an
      // unhandled promise rejection; this minimal control has no error surface.
      setIsPending(false);
    }
  }

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={handleSignOut}
      className={cn(buttonVariants({ variant: "outline" }))}
    >
      Sign out
    </button>
  );
}
