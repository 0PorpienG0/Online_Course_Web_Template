"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu } from "@base-ui/react/menu";

import { signOut, useSession } from "@/features/auth/client";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// Auth-aware right-hand slice of the nav. Resolves login state on the client via
// useSession (same hook auth-form uses) so the prerendered-static landing pages
// stay static — only this slice hydrates. Logged out: the original "Sign in" CTA.
// Logged in: an avatar circle (the user's initial) opening a menu with name,
// email, and Sign out.
export function NavAuth() {
  const router = useRouter();
  const { data: session, isPending } = useSession();

  // First paint, before the session resolves: a neutral circle the same size as
  // the avatar, so the nav doesn't flash "Sign in" then shift to the avatar.
  if (isPending) {
    return <div className="size-7 rounded-full bg-muted" aria-hidden />;
  }

  if (!session) {
    return (
      <Link href="/login" className={cn(buttonVariants({ size: "sm" }))}>
        Sign in
      </Link>
    );
  }

  const { name, email } = session.user;
  const initial = (name || email).charAt(0).toUpperCase();

  async function handleSignOut() {
    await signOut();
    // Re-render signed-out. On a gated page (/watch) this re-runs the server
    // enrollment guard, which bounces to login.
    router.refresh();
  }

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Account menu"
        className="inline-flex size-7 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground transition-opacity outline-none hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {initial}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={8}>
          <Menu.Popup className="z-[60] min-w-48 rounded-lg border border-border bg-background p-1 text-sm shadow-md outline-none">
            <div className="min-w-0 px-2 py-1.5">
              <p className="truncate font-medium text-foreground">{name}</p>
              <p className="truncate text-xs text-muted-foreground">{email}</p>
            </div>
            <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
            <Menu.Item
              onClick={handleSignOut}
              className="cursor-pointer rounded-md px-2 py-1.5 text-muted-foreground transition-colors outline-none select-none data-[highlighted]:bg-muted data-[highlighted]:text-foreground"
            >
              Sign out
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
