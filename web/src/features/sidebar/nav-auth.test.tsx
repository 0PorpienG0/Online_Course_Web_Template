// @vitest-environment jsdom
//
// NavAuth account menu tests.
//
// H5 — the Menu.Popup must sit above the mobile drawer backdrop (z-40) and
// drawer (z-50) in app-sidebar.tsx, so it needs z-[60] (matching the
// BottomSheet scrim/card precedent) instead of the current z-30.
// L4 — the display-name <p> must truncate like the email <p> beside it.
//
// Mirrors the mocking idiom in app-sidebar.test.tsx: mock next/navigation
// (useRouter, since NavAuth calls router.refresh() on sign-out) and
// @/features/auth/client's useSession/signOut so the signed-in branch
// renders without a real better-auth round-trip.
//
// The Menu (base-ui) popup portals to document.body via Menu.Portal, but RTL's
// `screen` queries already default to `document.body` as the base element, so
// no special portal-querying is needed — `screen.getByText(...)` finds
// portaled content the same as in-container content.

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mockRouterRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRouterRefresh }),
}));

const mockSignOut = vi.fn();

vi.mock("@/features/auth/client", () => ({
  useSession: () => ({
    data: {
      user: { name: "Ada Lovelace", email: "ada@example.com" },
    },
    isPending: false,
  }),
  signOut: () => mockSignOut(),
}));

import { NavAuth } from "./nav-auth";

describe("NavAuth — account menu", () => {
  it("H5: the account menu popup carries z-[60] so it sits above the mobile drawer", () => {
    render(<NavAuth />);

    fireEvent.click(screen.getByRole("button", { name: /account menu/i }));

    const name = screen.getByText("Ada Lovelace");
    const popup = name.closest('[role="menu"]') ?? name.parentElement?.parentElement;
    expect(popup).not.toBeNull();
    expect(popup?.className).toEqual(expect.stringContaining("z-[60]"));
  });

  it("L4: the display name truncates like the email beside it", () => {
    render(<NavAuth />);

    fireEvent.click(screen.getByRole("button", { name: /account menu/i }));

    const name = screen.getByText("Ada Lovelace");
    expect(name.className).toEqual(expect.stringContaining("truncate"));
  });
});
