"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu } from "@base-ui/react/menu";
import { useMemo } from "react";
import { FlameIcon, KeyIcon, SignOutIcon, UserIcon } from "@/shared/ui/n00-icons";

import { signOut, useSession } from "@/features/auth/client";
import { buildActivitySample } from "@/features/dashboard/home-sample";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// The top bar's account control (N00): an avatar with a soft brand ring that
// opens a menu — who you are, this week's study flames, the streak / goal /
// access rows (SAMPLE data until daily activity is recorded, tagged "Sample"),
// then Account, Change password and Sign out.
// Resolves login state on the client via useSession, so only this slice
// hydrates. Logged out: a plain "Sign in" CTA.

const ITEM_CLASS =
  "flex min-h-10 cursor-pointer items-center gap-2.5 rounded-[9px] px-2 text-sm text-foreground outline-none select-none transition-[background-color] duration-150 data-[highlighted]:bg-[#f4f4f5] [&_svg]:size-[18px]";

function SampleTag() {
  return (
    <span className="inline-flex items-center rounded-full bg-[#fff3d6] px-[7px] py-px text-[11px] leading-[1.5] font-medium text-[#7a5200]">
      Sample
    </span>
  );
}

export function NavAuth({ access = "Lifetime access" }: { access?: string }) {
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const sample = useMemo(() => buildActivitySample(new Date()), []);
  // The avatar ring fills with today's goal progress (N00).
  const goalPct = Math.min(100, Math.round((sample.todayMinutes / sample.goalMinutes) * 100));

  // First paint, before the session resolves: a neutral circle the same size
  // as the avatar, so the bar doesn't flash "Sign in" then shift.
  if (isPending) {
    return <div className="size-[37px] rounded-full bg-muted" aria-hidden />;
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
    // Re-render signed-out. On a gated page this re-runs the server guard,
    // which bounces to login.
    router.refresh();
  }

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Account menu"
        className="grid size-[37px] place-items-center rounded-full p-[2.5px] outline-none transition-[scale] duration-150 active:scale-94 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        style={{ background: `conic-gradient(#f97316 0 ${goalPct}%, #e5e5e8 0)` }}
      >
        <span className="grid size-full place-items-center rounded-full bg-[#d9d4ca] text-[13px] font-semibold text-[#4a463f] shadow-[0_0_0_2px_var(--background)]">
          {initial}
        </span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={10}>
          <Menu.Popup className="z-[60] grid w-[min(300px,calc(100vw-32px))] origin-[var(--transform-origin)] gap-2.5 rounded-[18px] bg-popover p-3.5 text-sm shadow-[0_0_0_1px_rgb(0_0_0/0.07),0_24px_50px_-18px_rgb(0_0_0/0.35)] outline-none transition-[opacity,scale,translate] duration-[320ms] ease-out-expo data-[ending-style]:-translate-y-1 data-[ending-style]:scale-[0.94] data-[ending-style]:opacity-0 data-[ending-style]:duration-200 data-[starting-style]:-translate-y-1 data-[starting-style]:scale-[0.94] data-[starting-style]:opacity-0 motion-reduce:transition-none">
            <div className="flex min-w-0 items-center gap-2.5 pb-1">
              <span
                aria-hidden="true"
                className="grid size-10 flex-none place-items-center rounded-full bg-[#d9d4ca] text-[13px] font-semibold text-[#4a463f]"
              >
                {initial}
              </span>
              <div className="min-w-0">
                <p className="truncate leading-[1.35] font-semibold text-foreground">{name}</p>
                <p className="truncate text-[12.5px] leading-[1.35] text-muted-foreground">{email}</p>
              </div>
            </div>
            <ol
              aria-label="This week"
              className="grid grid-cols-7 gap-1 rounded-xl bg-[#faf8f6] px-1.5 py-2"
            >
              {sample.week.map((d, i) => {
                const today = i === sample.week.length - 1;
                return (
                  <li
                    key={i}
                    className={cn(
                      "grid justify-items-center gap-0.5",
                      today ? "text-[#c2410c]" : d.minutes > 0 ? "text-[#f97316]" : "text-[#d6d3cf]",
                    )}
                  >
                    <FlameIcon
                      className="n00-pop size-[18px] fill-current"
                      style={{ "--k": i } as React.CSSProperties}
                      strokeWidth={0}
                      aria-hidden="true"
                    />
                    <small className={cn("text-[10.5px]", today ? "font-bold text-foreground" : "text-muted-foreground")}>
                      {d.label}
                      <span className="sr-only">{d.minutes > 0 ? ", studied" : ", no study"}</span>
                    </small>
                  </li>
                );
              })}
            </ol>
            <dl className="grid gap-2.5 text-[13px]">
              <div className="flex items-center justify-between gap-2.5">
                <dt className="text-muted-foreground">Day streak</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                  {sample.streakDays} days
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2.5">
                <dt className="text-muted-foreground">Today&apos;s goal</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                  {sample.todayMinutes} / {sample.goalMinutes} min <SampleTag />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2.5">
                <dt className="text-muted-foreground">Access</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                  {access}
                </dd>
              </div>
            </dl>
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.Item render={<Link href="/account" />} className={ITEM_CLASS}>
              <UserIcon aria-hidden="true" />
              Account
            </Menu.Item>
            <Menu.Item render={<Link href="/account/change-password" />} className={ITEM_CLASS}>
              <KeyIcon aria-hidden="true" />
              Change password
            </Menu.Item>
            <Menu.Item
              onClick={handleSignOut}
              className={cn(ITEM_CLASS, "text-[#b91c1c]")}
            >
              <SignOutIcon aria-hidden="true" />
              Sign out
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
