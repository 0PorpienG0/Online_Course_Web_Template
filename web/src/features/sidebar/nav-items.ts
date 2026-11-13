import type { ComponentType } from "react";
import { ShieldCheck } from "lucide-react";
import { BookIcon, HomeIcon, UserIcon } from "@/shared/ui/n00-icons";

// Single source for the app shell's navigation: the desktop sidebar, the phone
// tab bar, the top bar's page title and the search palette all read from here,
// so a label or route can never drift between them.

export type NavItem = {
  href: string;
  label: string;
  /** Short label for the phone tab bar, where width is tight. */
  short: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean | "true" | "false" }>;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", short: "Home", icon: HomeIcon },
  { href: "/courses", label: "My courses", short: "Courses", icon: BookIcon },
  { href: "/account", label: "Account", short: "Account", icon: UserIcon },
];

export const ADMIN_ITEM: NavItem = {
  href: "/admin",
  label: "Admin",
  short: "Admin",
  icon: ShieldCheck,
};

export function navItemsFor(isStaff: boolean): NavItem[] {
  return isStaff ? [...NAV_ITEMS, ADMIN_ITEM] : NAV_ITEMS;
}

/** The app's short name (manifest.ts `short_name`) — the brand in the shell. */
export const APP_SHORT_NAME = "Courses";

// Exact match for "/" (else every route would highlight Home).
// Exact-or-prefix for the rest, so a nested route under /courses (that still
// renders inside this layout) also highlights My courses.
export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isWatchRoute(pathname: string): boolean {
  return pathname === "/watch" || pathname.startsWith("/watch/");
}

/**
 * The page name the top bar shows. Nested routes get a name of their own
 * where the nav label would mislead (a course page is not "My courses").
 */
export function pageTitleFor(pathname: string): string {
  if (pathname === "/") return "Home";
  if (pathname === "/courses") return "My courses";
  if (pathname.startsWith("/courses/")) return "Course";
  if (pathname === "/account/change-password") return "Change password";
  if (pathname === "/account" || pathname.startsWith("/account/")) return "Account";
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "Admin";
  if (isWatchRoute(pathname)) return "Lesson";
  return APP_SHORT_NAME;
}
