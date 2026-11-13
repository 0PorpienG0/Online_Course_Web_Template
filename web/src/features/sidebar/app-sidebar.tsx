"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PanelIcon } from "@/shared/ui/n00-icons";

import { cn } from "@/shared/utils/cn";
import { BrandMark } from "./brand-mark";
import { isNavItemActive, isWatchRoute, navItemsFor } from "./nav-items";

// N00 desktop sidebar (md and up). Navigation only: brand, the nav list with a
// raised indicator that slides to the active row, and a Collapse button at the
// foot that folds it to a 76px icon rail. Phones get the bottom TabBar
// instead — this whole column is hidden below md.
//
// Role can't be resolved on the client, so the server layout resolves it and
// passes it down as `isStaff`.
//
// `collapsed` is persisted to localStorage (effect-guarded, so SSR never
// touches it). Collapsing is instant — no width animation — by design.
//
// Watch-route auto-collapse (ephemeral): on `/watch` or `/watch/*` the rail
// defaults to collapsed regardless of the persisted preference. The user can
// still expand it while watching, but that expansion is component-local only
// — it does NOT write localStorage. Leaving watch restores the global
// preference; returning to watch re-defaults to collapsed.

const COLLAPSE_STORAGE_KEY = "app-sidebar-collapsed";

// Row height (42px) + gap (2px): the indicator's step per row.
const ROW_STEP_PX = 44;

export function AppSidebar({ isStaff }: { isStaff: boolean }) {
  const pathname = usePathname();
  const onWatch = isWatchRoute(pathname);
  // Pure derivation from pathname, identical on server and client, so it's
  // safe to seed the initial state directly (no hydration mismatch): a first
  // watch render is collapsed with no flash of the expanded rail.
  const [collapsed, setCollapsed] = useState(onWatch);

  const [prevOnWatch, setPrevOnWatch] = useState(onWatch);
  if (onWatch !== prevOnWatch) {
    setPrevOnWatch(onWatch);
    if (onWatch) setCollapsed(true);
  }

  useEffect(() => {
    if (onWatch) return;
    try {
      // Effect-only on purpose: the stored value is unknowable during SSR,
      // so it must be applied after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCollapsed(window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1");
    } catch {
      // localStorage blocked (private mode) — default to expanded.
    }
  }, [onWatch]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      // On watch, expansion is ephemeral — never persist it.
      if (!onWatch) {
        try {
          window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
        } catch {
          // ignore — worst case the preference doesn't survive a reload.
        }
      }
      return next;
    });
  }

  const items = navItemsFor(isStaff);
  const activeIndex = items.findIndex((item) => isNavItemActive(pathname, item.href));

  return (
    <aside
      data-testid="app-sidebar"
      data-collapsed={collapsed ? "true" : "false"}
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-[#fafafa] px-3 pt-2.5 pb-4 md:flex",
        collapsed ? "w-[76px]" : "w-64",
      )}
    >
      <div className={cn("flex h-11 items-center", collapsed ? "justify-center" : "pl-1.5")}>
        <BrandMark showName={!collapsed} />
      </div>

      <nav aria-label="Main" className="relative mt-[18px] grid gap-0.5">
        {activeIndex >= 0 && (
          <span
            aria-hidden="true"
            data-testid="nav-indicator"
            className={cn(
              "absolute top-0 h-[42px] rounded-[10px] bg-background shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_6px_-2px_rgb(0_0_0/0.12)] transition-transform duration-[450ms] ease-spring motion-reduce:transition-none",
              "before:absolute before:top-[11px] before:bottom-[11px] before:w-[3px] before:rounded-r-[3px] before:bg-primary",
              collapsed ? "inset-x-1 before:-left-4" : "inset-x-0 before:-left-3",
            )}
            style={{ transform: `translateY(${activeIndex * ROW_STEP_PX}px)` }}
          />
        )}
        {items.map(({ href, label, icon: Icon }) => {
          const active = isNavItemActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              aria-label={collapsed ? label : undefined}
              title={collapsed ? label : undefined}
              className={cn(
                "relative z-10 flex h-[42px] items-center gap-3 rounded-[10px] text-[14.5px] whitespace-nowrap outline-none transition-[color,background-color,opacity,scale] duration-[250ms] ease-out-expo [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.96] active:duration-150",
                collapsed ? "justify-center" : "px-[15px]",
                active
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground",
              )}
            >
              <Icon className="size-[18px] shrink-0" aria-hidden="true" />
              {!collapsed && <span>{label}</span>}
            </Link>
          );
        })}
      </nav>

      <button
        type="button"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        onClick={toggleCollapsed}
        title={collapsed ? "Expand sidebar" : undefined}
        className={cn(
          "mt-auto flex h-[42px] items-center gap-3 rounded-[10px] text-sm whitespace-nowrap text-muted-foreground outline-none transition-[background-color] duration-200 hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
          collapsed ? "justify-center" : "px-[15px]",
        )}
      >
        <PanelIcon
          className={cn("size-[18px] shrink-0", collapsed && "rotate-180")}
          aria-hidden="true"
        />
        {!collapsed && <span>Collapse</span>}
      </button>
    </aside>
  );
}
