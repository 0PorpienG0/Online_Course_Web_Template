// @vitest-environment jsdom
//
// BEHAVIOURAL tests for the admin sidebar sub-nav (subtask 2 of 3).
//
// Locked decisions this file asserts (do not re-litigate — see the task brief):
//  - "ผู้ดูแล" keeps its own /admin destination AND expands 5 children,
//    left-aligned flush with every other nav row (no indent).
//  - The children are ALWAYS shown for a staff viewer, on every page — not
//    route-derived. There is no collapsed/expanded state tied to pathname.
//  - Active-state carve-out: only the deepest match gets the ember mark
//    (isParentNavActive) — a child claiming the route un-marks the parent.
//  - renderNavList is shared by both the desktop rail and the mobile drawer,
//    so one set of assertions against the drawer proves the reuse.
//
// Follows the mocking/setup conventions of app-sidebar.test.tsx.

import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let mockPathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/features/auth/client", () => ({
  signOut: vi.fn(),
}));

import { AppSidebar } from "./app-sidebar";
import type { SidebarViewer } from "./viewer";

const ADMIN_VIEWER: SidebarViewer = {
  name: "Ada Admin",
  email: "ada-admin@example.com",
  role: "admin",
};

const STUDENT_VIEWER: SidebarViewer = {
  name: "Sam Student",
  email: "sam@example.com",
  role: "student",
};

const ADMIN_CHILDREN = [
  { href: "/admin/courses", label: "คอร์ส" },
  { href: "/admin/enroll", label: "เพิ่มสิทธิ์" },
  { href: "/admin/register", label: "สร้างบัญชี" },
  { href: "/admin/revoke", label: "เพิกถอนสิทธิ์" },
  { href: "/admin/leases", label: "เซสชันการรับชม" },
];

function resetPathAndStorage(path = "/") {
  mockPathname = path;
  window.localStorage.clear();
  document.body.style.overflow = "";
}

describe("AppSidebar — admin sub-nav visibility", () => {
  beforeEach(() => resetPathAndStorage());

  it("renders all 5 admin children on a non-admin route too, none marked active", () => {
    mockPathname = "/";
    render(<AppSidebar isStaff viewer={ADMIN_VIEWER} />);

    for (const child of ADMIN_CHILDREN) {
      const link = document.querySelector(`[data-nav-target="${child.href}"]`);
      expect(link).not.toBeNull();
      expect(link).toHaveAttribute("data-active", "false");
    }
  });

  it("renders all 5 admin children with correct hrefs and Thai labels on /admin, and marks the parent active (deepest-match fallback)", () => {
    mockPathname = "/admin";
    render(<AppSidebar isStaff viewer={ADMIN_VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    for (const child of ADMIN_CHILDREN) {
      const link = within(desktop).getByText(child.label).closest("a");
      expect(link).not.toBeNull();
      expect(link).toHaveAttribute("data-nav-target", child.href);
    }

    // Not getByText: "ผู้ดูแลระบบ" is also the admin role label rendered in the
    // header block, so it is ambiguous by text alone — scope by the parent
    // row's own nav target instead.
    const parent = desktop.querySelector('[data-nav-target="/admin"]');
    expect(parent).not.toBeNull();
    expect(parent).toHaveAttribute("data-active", "true");
    expect(parent).toHaveAttribute("aria-current", "page");
  });

  it("activates only the Courses child on /admin/courses — parent is NOT active", () => {
    mockPathname = "/admin/courses";
    render(<AppSidebar isStaff viewer={ADMIN_VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const coursesLink = document.querySelector('[data-nav-target="/admin/courses"]');
    expect(coursesLink).toHaveAttribute("data-active", "true");
    expect(coursesLink).toHaveAttribute("aria-current", "page");

    const parent = desktop.querySelector('[data-nav-target="/admin"]');
    expect(parent).not.toBeNull();
    expect(parent).not.toHaveAttribute("aria-current");
    expect(parent?.querySelector('[data-testid="nav-active-mark"]')).toBeNull();
  });

  it("keeps Courses active via prefix-match on a nested course-editor route, parent still inactive", () => {
    mockPathname = "/admin/courses/some-nested-id";
    render(<AppSidebar isStaff viewer={ADMIN_VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const coursesLink = document.querySelector('[data-nav-target="/admin/courses"]');
    expect(coursesLink).toHaveAttribute("data-active", "true");

    const parent = desktop.querySelector('[data-nav-target="/admin"]');
    expect(parent).not.toHaveAttribute("aria-current");
  });

  it("activates only Enroll on /admin/enroll — Courses and parent are not active", () => {
    mockPathname = "/admin/enroll";
    render(<AppSidebar isStaff viewer={ADMIN_VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const enrollLink = document.querySelector('[data-nav-target="/admin/enroll"]');
    expect(enrollLink).toHaveAttribute("data-active", "true");

    const coursesLink = document.querySelector('[data-nav-target="/admin/courses"]');
    expect(coursesLink).toHaveAttribute("data-active", "false");

    const parent = desktop.querySelector('[data-nav-target="/admin"]');
    expect(parent).not.toHaveAttribute("aria-current");
  });

  it("shows no ผู้ดูแล row and no admin children at all for a non-staff viewer, on any pathname", () => {
    mockPathname = "/admin/courses";
    render(<AppSidebar isStaff={false} viewer={STUDENT_VIEWER} />);

    expect(screen.queryByText("ผู้ดูแลระบบ")).not.toBeInTheDocument();
    for (const child of ADMIN_CHILDREN) {
      expect(document.querySelector(`[data-nav-target="${child.href}"]`)).toBeNull();
    }
  });

  it("renders the same 5 children (with Register active) in the mobile drawer, proving renderNavList's shared implementation", () => {
    mockPathname = "/admin/register";
    render(<AppSidebar isStaff viewer={ADMIN_VIEWER} />);

    const drawer = screen.getByTestId("mobile-disclosure");
    for (const child of ADMIN_CHILDREN) {
      const link = within(drawer).getByText(child.label).closest("a");
      expect(link).not.toBeNull();
      expect(link).toHaveAttribute("data-nav-target", child.href);
    }

    const registerLink = within(drawer).getByText("สร้างบัญชี").closest("a");
    expect(registerLink).toHaveAttribute("data-active", "true");
    expect(registerLink).toHaveAttribute("aria-current", "page");
  });
});
