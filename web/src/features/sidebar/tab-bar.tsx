"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { cn } from "@/shared/utils/cn";
import { isNavItemActive, isWatchRoute, navItemsFor } from "./nav-items";

// N00 phone navigation (below md): a glass tab bar pinned to the bottom edge,
// replacing the old hamburger drawer. The active tab turns brand blue with a
// heavier stroke and a small pop — no pill behind it. Hidden on /watch, where
// the player owns the bottom of the screen.
//
// Renders an in-flow spacer of the bar's height too, so page content can
// scroll clear of the fixed bar without every page padding itself.
export function TabBar({ isStaff }: { isStaff: boolean }) {
  const pathname = usePathname();
  // The pop plays only after the learner moves between tabs, not on load (N00).
  const [firstPath] = useState(pathname);
  const moved = pathname !== firstPath;
  if (isWatchRoute(pathname)) return null;

  const items = navItemsFor(isStaff);

  return (
    <>
      <div aria-hidden="true" className="h-[calc(70px+env(safe-area-inset-bottom))] md:hidden" />
      <nav
        aria-label="Main"
        data-testid="tab-bar"
        className="fixed inset-x-0 bottom-0 z-40 grid bg-background/[0.93] px-2.5 pt-1.5 pb-[calc(12px+env(safe-area-inset-bottom))] shadow-[0_-1px_0_rgb(0_0_0/0.06),0_-10px_24px_-18px_rgb(0_0_0/0.25)] backdrop-blur-[18px] backdrop-saturate-[1.7] md:hidden"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map(({ href, short, icon: Icon }) => {
          const active = isNavItemActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "grid min-h-[52px] content-center justify-items-center gap-[3px] rounded-xl text-[11.5px] tracking-[0.01em] outline-none transition-[color,scale] duration-[250ms] ease-out-expo [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.96] active:duration-150",
                active ? "font-semibold text-primary" : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon
                aria-hidden="true"
                strokeWidth={active ? 2.2 : 2}
                // Keyed on the active route so the pop replays on each switch.
                key={active ? `on-${pathname}` : "off"}
                className={cn(
                  "size-[22px] transition-[stroke-width,translate] duration-300 ease-out-expo",
                  active && moved && "animate-tab-pop motion-reduce:animate-none",
                )}
              />
              <span>{short}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
