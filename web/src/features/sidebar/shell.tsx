"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { Role } from "@/features/admin/types";

// Shared plumbing for the three AppSidebar design directions.
//
// What lives here is deliberately ONLY the stuff the contract owns — the
// destination list, the active-route rule, the mobile-disclosure a11y/history
// machinery, the collapse preference. None of it expresses a design decision.
// Every visual/structural choice (rail-vs-page, how ember marks active, what
// the mobile surface IS, the icon set, what extra information is surfaced)
// lives in the variant files, because that is the thing being chosen between.
//
// Ported verbatim in behaviour from app-sidebar.tsx: the drawer effect's
// scroll-lock / Escape / focus-restore / synthetic-history dance is the
// contract, and three independent re-derivations of it would be three
// independent chances to reintroduce the Android Back loop.

export const COLLAPSE_STORAGE_KEY = "app-sidebar-collapsed";

export type NavDestination = { href: string; label: string };

// Which of AppSidebar's two mounted instances a Footer render is standing in
// for (9a). AppSidebar already renders Footer twice — once in the mobile
// drawer, once in the desktop rail — as two CSS-gated subtrees, so the parent
// already knows the context without any client-side media-query detection.
// `surface` crosses this boundary; `collapsed` never does — the footer has no
// business knowing the rail's width, only which chrome it is sitting in.
export type FooterSurface = "rail" | "drawer";

// FIXTURE — user-approved Thai copy (Q2, 2026-07-15). Not a variant's to change.
// These strings are also the app's first Thai glyphs anywhere: until now the
// product shipped zero Thai UI copy, so Bai Jamjuree / Anuphan downloaded on
// every page and rendered nothing (they sit after Geist for per-glyph pickup).
//
// MEASURED, not assumed (headless Chromium, real Google-Fonts thai subsets,
// canvas actualBoundingBox ink extents — the numbers every variant here is
// sized against):
//
//   @16px            ink height   width
//   ผู้ดูแลระบบ  Anuphan 500        19px      72.4px
//   ผู้ดูแลระบบ  Bai Jamjuree 600   21px      78.0px
//   คอร์สของฉัน  Bai Jamjuree 600   16px      86.4px
//   คุณอยู่ที่นี่ Bai Jamjuree 600   25px      65.8px
//   "My Courses" Bai Jamjuree 600   14px      82.2px
//   "Administrator" Bai Jamjuree    11px      98.7px
//
// Two conclusions, one of them the opposite of the brief's expectation:
//
//  1. HEIGHT is the real cost, and it is worse than "Thai needs more leading".
//     Tailwind's `text-base` line box is 24px. ผู้ดูแลระบบ inks 21px of that
//     in the display face (5–6px of it BELOW the baseline, from the below-vowel
//     in ผู้ + ดู), leaving 3px total. คุณอยู่ที่นี่ inks 25px and would CLIP
//     against a default text-base line box — a stacked tone-mark-over-vowel is
//     taller than the font's own em box. Hence `leading-7` on every Thai label
//     here, and `leading-9` where B sets Thai at 18px.
//  2. WIDTH goes the other way: Thai is NARROWER than the English it replaced
//     (ผู้ดูแลระบบ 78px vs "Administrator" 99px). The rail was never at risk of
//     being too narrow for Thai — the old w-60 was sized for Latin and Thai
//     hands width BACK. So none of these directions buys width to fit Thai;
//     they spend the savings on vertical air instead.
export const NAV_DESTINATIONS: NavDestination[] = [
  { href: "/", label: "หน้าหลัก" },
  { href: "/courses", label: "คอร์สของฉัน" },
  { href: "/account", label: "บัญชี" },
];

export const ADMIN_DESTINATION: NavDestination = { href: "/admin", label: "ผู้ดูแลระบบ" };

// TODO(brand): replace with the real product name. Pending the user across four
// sessions; decision 6b authorises shipping the placeholder behind this TODO
// rather than blocking the redesign on it. It is deliberately NOT invented here.
//
// PLACEHOLDER — manifest.ts's English `short_name`, and deliberately the one
// non-Thai string in an otherwise all-Thai shell. It is the first thing in the
// rail header, so it is also the most visible string in the app.
export const BRAND_PLACEHOLDER = "Courses";

// Thai role labels. `viewer.role` is the one server-resolved field today's
// sidebar throws away entirely (it forwards `viewer` to the footer and never
// reads it), and it costs zero extra queries — getViewerRole is cache()d and
// resolveIsStaff already called it for the same user in the same request.
const ROLE_LABEL_TH: Record<Role, string> = {
  student: "นักเรียน",
  teacher: "ผู้สอน",
  admin: "ผู้ดูแลระบบ",
};

export function roleLabelTh(role: Role | null): string {
  return role ? ROLE_LABEL_TH[role] : "ผู้ใช้";
}

// Exact match for "/" (else every route highlights Home); exact-or-prefix for
// the rest, so a nested route still marks its section.
export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Carve-out for the admin sub-nav, not a redefinition of isNavItemActive's
// rule: when a parent row expands into child rows (e.g. "ผู้ดูแล" over
// /admin/courses, /admin/enroll, ...), the deepest match wins. If any child
// already claims the route via isNavItemActive's own prefix rule, the parent
// reverts to a plain section header rather than double-marking. Only when no
// child claims it does the parent fall back to being the active one (e.g. the
// /admin hub itself, or an admin-adjacent route no child covers).
export function isParentNavActive(
  pathname: string,
  parentHref: string,
  childHrefs: string[],
): boolean {
  if (childHrefs.some((childHref) => isNavItemActive(pathname, childHref))) return false;
  return isNavItemActive(pathname, parentHref);
}

export function isWatchRoute(pathname: string): boolean {
  return pathname === "/watch" || pathname.startsWith("/watch/");
}

export function destinationsFor(isStaff: boolean): NavDestination[] {
  return isStaff ? [...NAV_DESTINATIONS, ADMIN_DESTINATION] : NAV_DESTINATIONS;
}

/**
 * The dismissible mobile surface's behaviour, minus any opinion about what the
 * surface looks like. Whatever a variant renders — drawer, curtain, sheet —
 * gets: Escape-to-close, body scroll lock, focus-in / focus-restore, and
 * Android hardware Back closing it exactly once without looping.
 */
export function useMobileDisclosure() {
  const [open, setOpen] = useState(false);

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const savedOverflow = useRef<string>("");
  // Android hardware Back is history.back() in the native shell: opening pushes
  // a synthetic entry so Back dismisses the menu instead of leaving the page.
  // Closing in place pops that entry ourselves — guarded so the resulting
  // popstate (which also closes) does not call back() again and loop.
  const poppedByUs = useRef(false);
  // A nav tap is a FORWARD navigation. Links navigate with `replace`, which
  // overwrites the synthetic entry, so cleanup must not also pop it.
  const navigating = useRef(false);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!open) return;

    savedOverflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = setTimeout(() => surfaceRef.current?.focus(), 0);

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);

    window.history.pushState({ drawer: true }, "");
    poppedByUs.current = false;
    navigating.current = false;

    function handlePopState() {
      poppedByUs.current = true;
      setOpen(false);
    }
    window.addEventListener("popstate", handlePopState);

    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("popstate", handlePopState);
      document.body.style.overflow = savedOverflow.current;
      toggleRef.current?.focus();
      if (!poppedByUs.current && !navigating.current) {
        window.history.back();
      }
    };
  }, [open]);

  function navigateAway() {
    navigating.current = true;
    setOpen(false);
  }

  return { open, setOpen, surfaceRef, toggleRef, navigateAway };
}

// ---------------------------------------------------------------------------
// Collapse-preference store (localStorage-backed, read via useSyncExternalStore)
//
// The rail's persisted collapse preference is read this way rather than
// hydrated in a mount effect, mirroring the stores in player-core.tsx and
// ios-install-hint.tsx. Two payoffs:
//   • SSR-safe: getServerSnapshot returns the same default the pre-hydration
//     markup rendered (expanded), and React reconciles to the real client
//     value after hydration WITHOUT a mismatch warning — and with no
//     flash-then-correct tick, since the real value is available on the
//     very first client render rather than a tick later via an effect.
//   • Lint-clean: no synchronous setState inside an effect body
//     (react-hooks/set-state-in-effect).
//
// This store is ONLY the persisted preference. The "force collapse on watch"
// override in useRailCollapse below stays component-local state, because it
// must never touch localStorage (watching is a RESPONSE to where you are,
// never a stored choice).
// ---------------------------------------------------------------------------

const collapseListeners = new Set<() => void>();

/** Read the persisted preference (client only). Falls back to expanded. */
function getCollapseSnapshot(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1";
  } catch {
    return false; // localStorage blocked (private mode) — default to expanded.
  }
}

/** Server render always sees the default (no localStorage on the server). */
function getCollapseServerSnapshot(): boolean {
  return false;
}

/** Subscribe to preference changes — our own writes plus cross-tab storage events. */
function subscribeCollapse(onChange: () => void): () => void {
  collapseListeners.add(onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === COLLAPSE_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    collapseListeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Persist a new preference and notify subscribers in this tab. */
function writeCollapsePreference(next: boolean): void {
  try {
    window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
  } catch {
    // ignore — worst case the preference doesn't survive a reload.
  }
  collapseListeners.forEach((cb) => cb());
}

/**
 * The desktop rail's collapse preference. Watching is a RESPONSE to where you
 * are, never a stored choice: on /watch the rail yields, and toggling it back
 * open while watching is component-local only.
 */
export function useRailCollapse(onWatch: boolean) {
  // The persisted preference — a genuine external-system read, sourced via
  // useSyncExternalStore (see store above) instead of a mount effect.
  const storedCollapsed = useSyncExternalStore(
    subscribeCollapse,
    getCollapseSnapshot,
    getCollapseServerSnapshot,
  );

  // Forcing the collapse when entering watch mode — and letting the viewer
  // un-yield locally while STILL watching, without ever persisting that as a
  // preference — is pure derived state from the `onWatch` prop, so it's
  // adjusted DURING RENDER (React's documented "adjusting state when a prop
  // changes" pattern, comparing against a previous value held in state)
  // rather than in an effect. Only consulted while onWatch is true below;
  // leaving watch falls straight back to storedCollapsed, not to this value.
  const [watchCollapsed, setWatchCollapsed] = useState(true);
  const [prevOnWatch, setPrevOnWatch] = useState(onWatch);
  if (onWatch !== prevOnWatch) {
    setPrevOnWatch(onWatch);
    if (onWatch) setWatchCollapsed(true);
  }

  const collapsed = onWatch ? watchCollapsed : storedCollapsed;

  function toggle() {
    if (onWatch) {
      // Component-local only — never persisted.
      setWatchCollapsed((prev) => !prev);
      return;
    }
    writeCollapsePreference(!storedCollapsed);
  }

  return { collapsed, toggle };
}
