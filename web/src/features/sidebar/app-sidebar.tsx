"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ComponentType } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Menu,
  ShieldCheck,
  UserCircle,
  X,
} from "lucide-react";

import { NavAuth } from "./nav-auth";
import { cn } from "@/shared/utils/cn";

// T3 — collapsible left sidebar for the (app) shell (dashboard, My Courses,
// future /account). Structural build on existing tokens only — no new
// design system; the visual pass is a later task.
//
// Role can't be resolved on the client, so the server layout resolves it
// (roleStore.getUserRole + resolveAdminAccess, same idiom as admin/layout.tsx)
// and passes it down as `isStaff`.
//
// Two independent pieces of client-only state, both effect-guarded so SSR
// never touches the browser APIs:
//   - `collapsed` (desktop rail vs full width) persisted to localStorage,
//     mirroring the ios-install-hint.tsx try/catch idiom.
//   - `mobileOpen` (off-canvas drawer below sm), never persisted — it's a
//     transient per-visit affordance, not a preference.
//
// Watch-route auto-collapse (desktop-only, ephemeral): on `/watch` or
// `/watch/*`, the rail defaults to collapsed regardless of the persisted
// preference. The user can still expand it while watching, but that
// expansion is component-local only — it does NOT write localStorage and
// does NOT mutate the global preference. Leaving watch restores the global
// preference; returning to watch re-defaults to collapsed. Mobile is
// unaffected — the drawer's own state/logic is untouched.

const COLLAPSE_STORAGE_KEY = "app-sidebar-collapsed";

type NavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
};

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/courses", label: "My Courses", icon: BookOpen },
  { href: "/account", label: "Account", icon: UserCircle },
];

const ADMIN_ITEM: NavItem = { href: "/admin", label: "Admin", icon: ShieldCheck };

// Exact match for "/" (else every route would highlight Dashboard).
// Exact-or-prefix for the rest, so a future nested route under /courses (that
// still renders inside this layout) also highlights My Courses.
function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar({ isStaff }: { isStaff: boolean }) {
  const pathname = usePathname();
  const onWatch = pathname === "/watch" || pathname.startsWith("/watch/");
  // Pure derivation from pathname, identical on server and client, so it's
  // safe to seed the initial state directly (no hydration mismatch): a
  // first watch render is collapsed with no flash of the expanded rail.
  const [collapsed, setCollapsed] = useState(onWatch);
  const [mobileOpen, setMobileOpen] = useState(false);

  // H4 — drawer a11y: inert-when-closed, scroll lock, Escape-to-close, and
  // focus management. Mirrors bottom-sheet.tsx's scroll-lock/focus effect
  // (~lines 92-137): save/restore state, cleanup removes the listener.
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const menuToggleRef = useRef<HTMLButtonElement | null>(null);
  const savedOverflow = useRef<string>("");
  // Android hardware Back closes the drawer purely web-side: opening pushes
  // a synthetic history entry, and the native shell's existing Back
  // handling calls history.back(), which fires `popstate` here. When we
  // instead close via X/Escape while that entry is still on the stack, we
  // pop it ourselves with a single history.back() call — guarded so the
  // resulting popstate (which also sets mobileOpen(false)) doesn't call
  // history.back() again and loop.
  const poppedByUsRef = useRef(false);
  // A nav-item tap is a *forward* navigation, not an in-place dismiss: the
  // drawer's links use `replace`, so the client navigation overwrites the
  // synthetic entry we pushed rather than stacking on top of it. In that
  // case the cleanup below must NOT also call history.back() — doing so
  // would race the navigation (bounce off the target route) and, when the
  // tap unmounts this component entirely, fire a spurious back nav on top.
  const navigatingRef = useRef(false);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!mobileOpen) return;

    // Lock scroll — save current value so we can restore it.
    savedOverflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move focus into the drawer.
    const focusTimer = setTimeout(() => drawerRef.current?.focus(), 0);

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);

    // Push a synthetic history entry so Android hardware Back (which the
    // native shell maps to history.back()) closes the drawer instead of
    // navigating away from the page underneath it.
    window.history.pushState({ drawer: true }, "");
    poppedByUsRef.current = false;
    navigatingRef.current = false;

    function handlePopState() {
      poppedByUsRef.current = true;
      setMobileOpen(false);
    }
    window.addEventListener("popstate", handlePopState);

    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("popstate", handlePopState);

      // Restore scroll lock.
      document.body.style.overflow = savedOverflow.current;

      // Restore focus to the hamburger/menu-toggle button.
      menuToggleRef.current?.focus();

      // If we're closing by an in-place dismiss (X button or Escape), pop
      // the synthetic entry we pushed so it doesn't linger on the history
      // stack. Skip this when the browser already popped it (popstate) or
      // when a nav-item tap is navigating forward with `replace` (which
      // overwrites the synthetic entry itself) — see navigatingRef above.
      if (!poppedByUsRef.current && !navigatingRef.current) {
        window.history.back();
      }
    };
  }, [mobileOpen]);

  // Restore the persisted collapse preference when leaving watch, and
  // re-default to collapsed when (re-)entering watch — both handled by
  // keying this effect on `onWatch`. Reading localStorage during render
  // would desync server/client HTML, so this stays effect-only.
  useEffect(() => {
    if (onWatch) {
      setCollapsed(true);
      return;
    }
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1");
    } catch {
      // localStorage blocked (private mode) — default to expanded.
    }
  }, [onWatch]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      // On watch, expansion is ephemeral — never persist or mutate the
      // global preference.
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

  const items = isStaff ? [...NAV_ITEMS, ADMIN_ITEM] : NAV_ITEMS;

  function renderNavList(railCollapsed: boolean, onNavigate?: () => void, replace = false) {
    return (
      <nav className="flex flex-1 flex-col gap-1 p-2">
        {items.map(({ href, label, icon: Icon }) => {
          const active = isNavItemActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              replace={replace}
              aria-current={active ? "page" : undefined}
              aria-label={railCollapsed ? label : undefined}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                active
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-5 shrink-0" aria-hidden="true" />
              <span className={cn(railCollapsed && "sr-only")}>{label}</span>
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <>
      {/* Mobile top bar — hamburger toggle, hidden at sm and above. Sticky +
          solid background so it stays pinned above scrolling page content
          now that the (app) layout stacks (flex-col) below sm. Full-width
          comes for free: the parent is a flex column, and flex-column
          children stretch by default. */}
      <div
        data-testid="sidebar-mobile-topbar"
        className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-background px-4 py-3 sm:hidden"
      >
        <button
          ref={menuToggleRef}
          type="button"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((prev) => !prev)}
          className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {mobileOpen ? (
            <X className="size-5" aria-hidden="true" />
          ) : (
            <Menu className="size-5" aria-hidden="true" />
          )}
        </button>
        {/* Short brand name (manifest.ts short_name — the same string the
            web app manifest reserves for limited-space contexts like this). */}
        <span className="text-sm font-medium text-foreground">Courses</span>
      </div>

      {/* Mobile off-canvas drawer — full-viewport opaque panel. Always
          mounted (so the slide transition can run); visibility is CSS-only.
          No backdrop: the panel itself covers the whole screen (matching
          the already-white status bar), so there's no "outside" left to dim
          or tap. Because the panel (z-50) paints over the sticky top bar
          (z-30), the top bar's toggle is occluded while open — so the panel
          owns its own top-right X close button. Other close affordances: a
          nav-item tap, Escape, or Android hardware Back (via the
          history/popstate hooks in the effect above). */}
      <div
        ref={drawerRef}
        data-testid="mobile-drawer"
        data-state={mobileOpen ? "open" : "closed"}
        tabIndex={-1}
        inert={!mobileOpen}
        className={cn(
          "fixed inset-0 z-50 flex w-full flex-col bg-background transition-transform duration-200 outline-none sm:hidden",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-end border-b border-border p-2">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        {renderNavList(
          false,
          () => {
            // Forward navigation, not an in-place dismiss — the `replace`
            // below overwrites the synthetic history entry, so the effect
            // cleanup must skip its history.back().
            navigatingRef.current = true;
            setMobileOpen(false);
          },
          true,
        )}
        <div className="border-t border-border p-2">
          <NavAuth />
        </div>
      </div>

      {/* Desktop sidebar — full width or icon-only rail, collapse persisted. */}
      <div
        className={cn(
          "hidden shrink-0 flex-col border-r border-border bg-background transition-[width] duration-200 sm:flex",
          collapsed ? "w-14" : "w-60",
        )}
      >
        <div className={cn("flex items-center border-b border-border p-2", collapsed ? "justify-center" : "justify-end")}>
          <button
            type="button"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            onClick={toggleCollapsed}
            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {collapsed ? (
              <ChevronRight className="size-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
        {renderNavList(collapsed)}
        <div className="border-t border-border p-2">
          <NavAuth />
        </div>
      </div>
    </>
  );
}
