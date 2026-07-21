"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import {
  BookOpen,
  GraduationCap,
  House,
  KeyRound,
  Menu,
  MonitorX,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  UserMinus,
  UserPlus,
  UserRound,
  X,
} from "lucide-react";

import { AccountFooter } from "./account-footer";
import type { SidebarViewer } from "./viewer";
import { cn } from "@/shared/utils/cn";
import { adminSurfacesForRole } from "@/features/admin/admin-surfaces";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";
import {
  BRAND_PLACEHOLDER,
  destinationsFor,
  isNavItemActive,
  isParentNavActive,
  isWatchRoute,
  roleLabelTh,
  useMobileDisclosure,
  useRailCollapse,
  type FooterSurface,
  type NavDestination,
} from "./shell";

// ═══════════════════════════════════════════════════════════════════════════
// DIRECTION A — "ดัชนี" / The Index — THE PICK, hybridised with C's toggle
// placement (4a).
//
// The premise: in a fully-closed tool you navigate a place you already live in.
// The shell should therefore behave like the index page of a book — quiet,
// typographic, structural — and not like a control panel. Nothing in it is
// louder than the content beside it.
//
// RAIL vs PAGE — answered: the rail IS the page (`bg-background`), separated by
// exactly one hairline `border-r border-border`. The deleted `--sidebar` token
// said "raised surface" (white); `surface` #FFFFFF sits 1.4% lighter than the
// page #FBFAF8, so a raised rail here buys a seam you can barely see in
// exchange for a second plane competing with the content cards — which ARE
// `surface`, and which DESIGN.md names the loudest element on the dashboard.
// Reserve white for content. The shell is page; the hairline is the whole
// structure it needs.
//
// EMBER MARKS ACTIVE — a 2px flush-left `ember` bar plus an `ember-ink` label
// in the display face at 600. NO fill. Hover is the opposite construction: a
// `muted` fill with a neutral label and no ember anywhere. The two states now
// differ in kind, not degree — you cannot hover your way into looking current.
//
// SURFACES WHAT THE PLAIN ONE DISCARDS: the flat list is grouped under Thai
// section kickers ("เมนู" / "ผู้ดูแล"), so staff can see that Admin is a
// different KIND of place rather than a fourth peer row; and the viewer's
// `role` — resolved by the server for free and thrown away today — is stated
// under the brand.
// ═══════════════════════════════════════════════════════════════════════════

type IconType = ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;

const ICONS: Record<string, IconType> = {
  "/": House,
  "/courses": GraduationCap,
  "/account": UserRound,
  "/admin": ShieldCheck,
  "/admin/courses": BookOpen,
  "/admin/enroll": UserPlus,
  "/admin/register": KeyRound,
  "/admin/revoke": UserMinus,
  "/admin/leases": MonitorX,
};

export function AppSidebar({
  isStaff,
  viewer,
  Footer = AccountFooter,
}: {
  isStaff: boolean;
  viewer: SidebarViewer;
  Footer?: ComponentType<{ viewer: SidebarViewer; surface: FooterSurface }>;
}) {
  const pathname = usePathname();
  const onWatch = isWatchRoute(pathname);
  const { collapsed, toggle } = useRailCollapse(onWatch);
  const { open, setOpen, surfaceRef, toggleRef, navigateAway } = useMobileDisclosure();

  const destinations = destinationsFor(isStaff);
  const primary = destinations.filter((d) => d.href !== "/admin");
  const staff = destinations.filter((d) => d.href === "/admin");

  // Plain render functions, not nested components: a component declared inside
  // a component is a new type on every render, so React remounts its subtree
  // (and react-hooks/static-components rightly errors on it).
  function renderNavRow({
    href,
    label,
    railCollapsed,
    replace = false,
    onNavigate,
    activeOverride,
  }: {
    href: string;
    label: string;
    railCollapsed: boolean;
    replace?: boolean;
    onNavigate?: () => void;
    // The "ผู้ดูแล" row's own active state is not the plain prefix rule — a
    // claimed child (e.g. /admin/courses) must un-mark it (isParentNavActive,
    // decision #5). Defaults to the plain computed value for every other row.
    activeOverride?: boolean;
  }) {
    const Icon = ICONS[href] ?? House;
    const active = activeOverride ?? isNavItemActive(pathname, href);

    return (
      <Link
        key={href}
        href={href}
        replace={replace}
        onClick={onNavigate}
        data-nav-target={href}
        data-active={active}
        aria-current={active ? "page" : undefined}
        aria-label={railCollapsed ? label : undefined}
        className={cn(
          // MEASURED (see shell.tsx): ผู้ดูแลระบบ inks 21px in the display
          // face at 16px — 6px of it below the baseline — against Tailwind's
          // 24px text-base line box. leading-7 (28px) buys the tone marks and
          // the below-vowel real air; min-h-11 lands the row on DESIGN.md's
          // 44px floor, which every row in the shipped component missed at 36px.
          "group relative flex min-h-11 items-center gap-3 rounded-md text-base leading-7 whitespace-nowrap overflow-hidden transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring",
          railCollapsed ? "mx-auto w-11 justify-center" : "pr-3 pl-4",
          active
            ? "font-heading font-semibold text-ember-ink"
            : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        {active ? (
          // 3b: the mark GROWS IN rather than simply appearing. It is
          // conditionally mounted, so it has no "before" frame of its own to
          // tween from — Tailwind's `starting:` variant (`@starting-style`)
          // supplies one: `scale-y-0` at mount, growing to the resting
          // `scale-y-100` over the 180ms short bucket with enter easing
          // (`ease-out`), honoring `motion-reduce`. `origin-center` anchors
          // the growth at the mark's own centre rather than its top. This
          // coexists with `-translate-y-1/2` (the row's own vertical
          // centring) because Tailwind v4 emits `translate` and `scale` as
          // independent CSS properties rather than folding both into one
          // `transform` — `transition-transform`'s `transition-property` is
          // `transform, translate, scale, rotate`, so it still covers this.
          <span
            data-testid="nav-active-mark"
            aria-hidden="true"
            className="absolute top-1/2 left-0 h-6 w-0.5 -translate-y-1/2 origin-center scale-y-100 starting:scale-y-0 rounded-full bg-ember transition-transform duration-[180ms] ease-out motion-reduce:transition-none"
          />
        ) : null}
        <Icon className="size-5 shrink-0" aria-hidden="true" />
        {/* 2b/1b/2a: kept mounted in BOTH states, not sr-only, so it can
            fade+slide rather than hard-swap. `absolute` when collapsed takes
            it out of flow — a static-width label would shove the icon
            off-centre in the 64px spine, since the icon is centred via this
            row's own `justify-center`. What actually stops the wrap is this
            row's own `whitespace-nowrap overflow-hidden` (above); this reveal
            is DESIGN.md's 180ms short bucket with enter easing (`ease-out`),
            independent of the rail's own 250ms medium-bucket width move — the
            same fade+slide engine the rail header block (below) now reuses. */}
        <span
          aria-hidden={railCollapsed ? "true" : undefined}
          className={cn(
            "whitespace-nowrap transition-[opacity,transform] duration-[180ms] ease-out motion-reduce:transition-none",
            railCollapsed
              ? "pointer-events-none absolute -translate-x-1 opacity-0"
              : "translate-x-0 opacity-100",
          )}
        >
          {label}
        </span>
      </Link>
    );
  }

  // DESIGN.md: kickers are body-sans 12px, 500–600, uppercase-ish tracking,
  // `muted` — never mono. Thai has no case, so tracking carries the register.
  //
  // 2a (missed pass, fixed here): this kicker used to be conditionally
  // MOUNTED (`!railCollapsed ? renderKicker(...) : null`), so the instant
  // collapse started the primary rows snapped up by its height instead of
  // transitioning — the one hard-swap the rest of this file's choreography
  // pass missed. Fix mirrors the staff kicker below: stay mounted in BOTH
  // rail states (its height stays in flow, so nothing jumps) and cross-fade
  // via opacity on the same 180ms short bucket. Unlike the staff kicker, it
  // has no divider counterpart — nothing swaps in to replace it — it just
  // fades out in place, reserving its own space.
  function renderKicker(text: string, railCollapsed: boolean) {
    return (
      <p
        key={`kicker-${text}`}
        aria-hidden={railCollapsed ? "true" : undefined}
        className={cn(
          "overflow-hidden px-4 pt-4 pb-1 text-xs font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground transition-opacity duration-[180ms] ease-out motion-reduce:transition-none",
          railCollapsed ? "pointer-events-none opacity-0" : "opacity-100",
        )}
      >
        {text}
      </p>
    );
  }

  // The 5 admin sub-nav children, role-filtered via the same registry the
  // /admin hub and header nav already use (adminSurfacesForRole) — never
  // hand-maintained here, so a teacher naturally sees whatever subset they're
  // authorized for. Label falls back to the surface's own English label,
  // mirroring quick-actions-strip.tsx's own fallback pattern.
  const adminChildren: NavDestination[] = adminSurfacesForRole(viewer.role).map(
    (surface) => ({
      href: surface.href,
      label:
        ADMIN_COPY.actions[surface.action as keyof typeof ADMIN_COPY.actions] ??
        surface.label,
    }),
  );
  const adminChildHrefs = adminChildren.map((c) => c.href);

  function renderNavList({ railCollapsed, replace = false }: { railCollapsed: boolean; replace?: boolean }) {
    const onNavigate = replace ? navigateAway : undefined;
    // Always shown for staff, on every page — not route-derived. Independent
    // of the rail's OWN collapse axis (decision #4) — railCollapsed only
    // changes how each row (parent or child) is drawn, never whether the
    // children render.
    const adminExpanded = adminChildren.length > 0;
    return (
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2">
        {renderKicker("เมนู", railCollapsed)}
        {primary.map((d) => renderNavRow({ ...d, railCollapsed, replace, onNavigate }))}
        {staff.length > 0 ? (
          <>
            {/* 2a: cross-fade rather than hard-swap. Both the divider and the
                kicker stay mounted in the same grid cell (`col-start-1
                row-start-1`), so the wrapper sizes to whichever is tallest
                and the swap is a 180ms opacity tween, not an unmount. The
                kicker text keeps its own accessible presence when expanded
                and goes `aria-hidden` (not removed) when collapsed. */}
            <div className="grid">
              <span
                aria-hidden="true"
                className={cn(
                  "col-start-1 row-start-1 mx-auto my-2 h-px w-6 self-center bg-border transition-opacity duration-[180ms] ease-out motion-reduce:transition-none",
                  railCollapsed ? "opacity-100" : "pointer-events-none opacity-0",
                )}
              />
              <p
                aria-hidden={railCollapsed ? "true" : undefined}
                className={cn(
                  "col-start-1 row-start-1 overflow-hidden px-4 pt-4 pb-1 text-xs font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground transition-opacity duration-[180ms] ease-out motion-reduce:transition-none",
                  railCollapsed ? "pointer-events-none opacity-0" : "opacity-100",
                )}
              >
                ผู้ดูแล
              </p>
            </div>
            {staff.map((d) =>
              renderNavRow({
                ...d,
                railCollapsed,
                replace,
                onNavigate,
                // "ผู้ดูแล" still navigates to /admin on click (decision #2) but
                // its ACTIVE state defers to the carve-out (decision #5): a
                // claimed child un-marks it, so only the deepest match glows.
                activeOverride: isParentNavActive(pathname, "/admin", adminChildHrefs),
              }),
            )}
            {adminExpanded
              ? adminChildren.map((child) =>
                  renderNavRow({ ...child, railCollapsed, replace, onNavigate }),
                )
              : null}
          </>
        ) : null}
      </nav>
    );
  }

  return (
    <>
      {/* Mobile top bar. */}
      <div className="flex items-center gap-2 border-b border-border bg-background px-3 py-2 sm:hidden">
        <button
          ref={toggleRef}
          type="button"
          data-nav-target="disclosure-toggle"
          aria-label={open ? "ปิดเมนู" : "เปิดเมนู"}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex size-11 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
        <span className="font-heading text-base font-semibold tracking-tight text-foreground">
          {BRAND_PLACEHOLDER}
        </span>
      </div>

      {/* Mobile drawer — 6a: TRUE full-screen, not an inset panel beside the
          page (REVERSES the earlier inset-drawer pick). A full-screen panel
          has no "outside" left to dim or tap, so the dimming backdrop this
          direction used to render here is gone entirely; dismissal stays via
          the close (X) button below, plus Back/Escape, both already wired by
          useMobileDisclosure. It still slides in from off-screen — the
          full-screen ENTER move takes DESIGN.md's 250ms medium bucket with
          enter easing (`ease-out`), one step up from the 200ms this drawer
          used as an inset panel. */}
      <div
        ref={surfaceRef}
        data-testid="mobile-disclosure"
        data-surface="drawer"
        data-state={open ? "open" : "closed"}
        tabIndex={-1}
        inert={!open}
        className={cn(
          "fixed inset-0 z-50 flex w-full flex-col bg-background transition-transform duration-[250ms] ease-out outline-none motion-reduce:transition-none sm:hidden",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-start justify-between gap-2 px-4 pt-3 pb-2">
          <div className="min-w-0">
            <p className="font-heading text-base font-semibold tracking-tight text-foreground">
              {BRAND_PLACEHOLDER}
            </p>
            <p className="text-xs text-muted-foreground">{roleLabelTh(viewer.role)}</p>
          </div>
          <button
            type="button"
            data-nav-target="disclosure-close"
            aria-label="ปิดเมนู"
            onClick={() => setOpen(false)}
            className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        {renderNavList({ railCollapsed: false, replace: true })}
        {/* 4a/5a: px-2 matches this drawer's own nav gutter (above) rather
            than a flat p-3, so the footer content column lines up with the
            nav rows; pt-2 (8px) is the same lower-rail rhythm the desktop
            rail strip uses below, for one consistent well under the
            divider. pb-3 stays the taller 12px so the trigger doesn't jam
            the viewport floor. The border-t stays full-bleed — this padding
            insets the CONTENT, not the divider, which still spans the
            padded box's (the drawer's) full width. */}
        <div className="border-t border-border px-2 pt-2 pb-3">
          <Footer viewer={viewer} surface="drawer" />
        </div>
      </div>

      {/* Desktop rail — page, not surface; one hairline is the whole structure. */}
      <div
        data-testid="app-sidebar-desktop"
        data-yielded={onWatch ? "true" : "false"}
        className={cn(
          "sticky top-0 hidden h-[100dvh] shrink-0 flex-col border-r border-border bg-background transition-[width] duration-[250ms] ease-in-out motion-reduce:transition-none sm:flex",
          // 64px collapsed, not 56px: a 44px target centred in 56px leaves 6px
          // gutters (off the 4px base) and the old rail's icon sat 2px off
          // centre. 64px centres a 44px hit area on the 4px grid exactly.
          collapsed ? "w-16" : "w-64",
        )}
      >
        {/* 4a: the collapse control lives in the header now, at A's own
            spacing (px-4 pt-4) — only its PLACEMENT came from direction C.
            1b: the brand/role block is kept mounted in both states (not
            sr-only) and fades+slides via the same engine the nav labels use
            below — `absolute` when collapsed takes it out of flow so it
            can't shove the toggle off-centre, which is why this row also
            needs its own `relative`. The button keeps its own
            `justify-center px-0` so it lands centred in the 64px spine once
            the brand block is out of flow. 2a: the toggle's own icon
            cross-fades (below) instead of hard-swapping. */}
        <div
          className={cn(
            "relative flex items-center gap-2 px-4 pt-4 pb-2",
            collapsed && "justify-center px-0",
          )}
        >
          <div
            aria-hidden={collapsed ? "true" : undefined}
            className={cn(
              "min-w-0 flex-1 overflow-hidden whitespace-nowrap transition-[opacity,transform] duration-[180ms] ease-out motion-reduce:transition-none",
              collapsed
                ? "pointer-events-none absolute -translate-x-1 opacity-0"
                : "translate-x-0 opacity-100",
            )}
          >
            <p className="truncate font-heading text-base font-semibold tracking-tight text-foreground">
              {BRAND_PLACEHOLDER}
            </p>
            <p className="text-xs text-muted-foreground">{roleLabelTh(viewer.role)}</p>
          </div>
          <button
            type="button"
            data-nav-target="rail-collapse"
            aria-label={collapsed ? "ขยายแถบเมนู" : "ย่อแถบเมนู"}
            aria-expanded={!collapsed}
            onClick={toggle}
            className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
          >
            {/* 2a: cross-fade rather than hard-swap — both icons stay
                mounted and opacity-tween at the 180ms reveal bucket, stacked
                via `relative`+`absolute` so neither swap shifts the button. */}
            <span className="relative flex size-5 items-center justify-center">
              <PanelLeftOpen
                aria-hidden="true"
                className={cn(
                  "absolute size-5 transition-opacity duration-[180ms] ease-out motion-reduce:transition-none",
                  collapsed ? "opacity-100" : "pointer-events-none opacity-0",
                )}
              />
              <PanelLeftClose
                aria-hidden="true"
                className={cn(
                  "absolute size-5 transition-opacity duration-[180ms] ease-out motion-reduce:transition-none",
                  collapsed ? "pointer-events-none opacity-0" : "opacity-100",
                )}
              />
            </span>
          </button>
        </div>

        {renderNavList({ railCollapsed: collapsed })}

        {/* 3a/4a/5a: one 8px lower-rail rhythm. px-2 is the nav list's own
            gutter (above) in BOTH rail states — expanded no longer gets a
            flat p-3 that would inset the footer's content 4px past the nav
            rows it sits under. pt-2 (8px) matches account-footer.tsx's
            `sideOffset={8}`: the trigger sits as far below the divider as
            the popover floats above it, so the popup opens into the same
            well it already floats above. pb-3 (12px) stays taller so the
            trigger doesn't jam the viewport floor — only the TOP pairs with
            the divider. The border-t stays full-bleed: this padding insets
            the strip's content, not its border, which still spans the
            padded box's (the rail's) full width. */}
        <div
          className={cn(
            "flex border-t border-border px-2 pt-2 pb-3",
            collapsed ? "justify-center" : "justify-start",
          )}
        >
          <Footer viewer={viewer} surface="rail" />
        </div>
      </div>
    </>
  );
}
