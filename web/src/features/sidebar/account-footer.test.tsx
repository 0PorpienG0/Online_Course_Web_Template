// @vitest-environment jsdom
//
// DESIGN-LOCK tests for the shipping AccountFooter — the assertions allowed to
// die with a future redesign (Q4's contract/design-lock split; the shared
// data/sign-out contract lives in account-footer.contract.test.tsx instead).
//
// What this pins, and why each is a real decision rather than an accident:
//
//   1a — the card is a FIXED 240px (`w-60`), never `w-64`. `w-64` is the
//        full rail; this card is the rail's inner content column
//        (256 - 8*2), which is what makes the expanded card land flush with
//        the nav rows instead of hanging 8px onto the page.
//   3a — no role chip in the card. Role is stated once, in the rail's header.
//   5a — one-press sign-out. No arming, no confirm step.
//   9a — `surface` selects popover ("rail") vs bottom sheet ("drawer");
//        `side="top" align="start"` is the rail popover's anchor.
//   8a — the drawer sheet pushes its own synthetic history entry so a single
//        Back unwinds the sheet before the host drawer, not instead of it.

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockRouterRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRouterRefresh }),
}));

const mockSignOut = vi.fn();

vi.mock("@/features/auth/client", () => ({
  signOut: () => mockSignOut(),
}));

import { AccountFooter } from "./account-footer";
import type { SidebarViewer } from "./viewer";

const STUDENT: SidebarViewer = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  role: "student",
};

const ADMIN: SidebarViewer = { ...STUDENT, role: "admin" };

const clickButton = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  mockSignOut.mockClear();
  mockRouterRefresh.mockClear();
});

afterEach(() => {
  // cleanup() BEFORE restoring mocks: an open drawer sheet's history-cleanup
  // effect fires on unmount, and it must still see a mocked `history.back` (if
  // a test installed one) rather than falling through to jsdom's real
  // implementation mid-teardown.
  cleanup();
  vi.restoreAllMocks();
});

// ── surface="rail" — the anchored popover ────────────────────────────────────

describe("account footer — surface=\"rail\" (default)", () => {
  it("renders a popover card, not a bottom sheet", () => {
    render(<AccountFooter viewer={STUDENT} surface="rail" />);

    clickButton(/เมนูบัญชี/);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByTestId("sheet-scrim")).not.toBeInTheDocument();
  });

  it("1a — the card is a fixed 240px (w-60), never w-64", () => {
    render(<AccountFooter viewer={STUDENT} surface="rail" />);

    clickButton(/เมนูบัญชี/);

    const card = screen.getByRole("dialog");
    expect(card.className).toEqual(expect.stringContaining("w-60"));
    expect(card.className).not.toMatch(/(^|\s)w-64(\s|$)/);
  });

  it("anchors upward from the rail's leading edge: side=top align=start", () => {
    render(<AccountFooter viewer={STUDENT} surface="rail" />);

    clickButton(/เมนูบัญชี/);

    const positioner = document.querySelector('[data-slot="account-card-positioner"]');
    expect(positioner).not.toBeNull();
    expect(positioner).toHaveAttribute("data-side", "top");
    expect(positioner).toHaveAttribute("data-align", "start");
  });

  it("3a — carries no role chip: an admin viewer's role never renders in the card", () => {
    render(<AccountFooter viewer={ADMIN} surface="rail" />);

    clickButton(/เมนูบัญชี/);

    const card = screen.getByRole("dialog");
    expect(card.querySelector("[data-intent]")).toBeNull();
    expect(card.textContent).not.toContain("ผู้ดูแลระบบ");
  });

  it("5a — signs out on a single press: no arm/confirm step, ever", async () => {
    render(<AccountFooter viewer={STUDENT} surface="rail" />);

    clickButton(/เมนูบัญชี/);
    expect(screen.queryByRole("button", { name: /ยกเลิก/ })).not.toBeInTheDocument();

    clickButton(/ออกจากระบบ/);

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockRouterRefresh).toHaveBeenCalledTimes(1));
  });
});

// ── surface="drawer" — the bottom sheet ──────────────────────────────────────

describe('account footer — surface="drawer"', () => {
  it("renders a bottom sheet, not a popover", () => {
    render(<AccountFooter viewer={STUDENT} surface="drawer" />);

    clickButton(/เมนูบัญชี/);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByTestId("sheet-scrim")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="account-card-positioner"]')).toBeNull();
  });

  it("3a — carries no role chip here either", () => {
    render(<AccountFooter viewer={ADMIN} surface="drawer" />);

    clickButton(/เมนูบัญชี/);

    const sheet = screen.getByRole("dialog");
    expect(sheet.querySelector("[data-intent]")).toBeNull();
    expect(sheet.textContent).not.toContain("ผู้ดูแลระบบ");
  });

  it("5a — signs out on a single press here too", async () => {
    render(<AccountFooter viewer={STUDENT} surface="drawer" />);

    clickButton(/เมนูบัญชี/);
    clickButton(/ออกจากระบบ/);

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockRouterRefresh).toHaveBeenCalledTimes(1));
  });

  it("8a — pushes exactly one synthetic history entry on open", () => {
    const pushSpy = vi.spyOn(window.history, "pushState");
    render(<AccountFooter viewer={STUDENT} surface="drawer" />);

    clickButton(/เมนูบัญชี/);

    expect(pushSpy).toHaveBeenCalledTimes(1);
  });

  it("8a — a hardware/gesture Back (popstate) closes the sheet without looping", () => {
    const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<AccountFooter viewer={STUDENT} surface="drawer" />);

    clickButton(/เมนูบัญชี/);
    const dialog = screen.getByRole("dialog");

    // fireEvent (not a raw window.dispatchEvent) so the resulting setState —
    // AccountFooter reacting to the sheet's onClose — is flushed inside act()
    // before the next assertion, the same way a real Back gesture's popstate
    // and its downstream re-render are never in the same macrotask as a test
    // assertion either.
    fireEvent(window, new PopStateEvent("popstate"));
    // The card slides out rather than vanishing (shared/ui/bottom-sheet's
    // exit animation); the dialog role only clears once that transition ends.
    fireEvent.transitionEnd(dialog);

    // The sheet dismisses in response, and does NOT call history.back() again
    // — that call would pop a SECOND entry (the host drawer's), which is
    // exactly the loop 8a exists to prevent.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(backSpy).not.toHaveBeenCalled();
  });

  it("8a — an in-place dismiss (scrim click) pops its own entry exactly once", () => {
    const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<AccountFooter viewer={STUDENT} surface="drawer" />);

    clickButton(/เมนูบัญชี/);
    const dialog = screen.getByRole("dialog");

    fireEvent.click(screen.getByTestId("sheet-scrim"));
    fireEvent.transitionEnd(dialog);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(backSpy).toHaveBeenCalledTimes(1);
  });
});

// ── account footer — trigger geometry (3a) ───────────────────────────────────
//
// 3a — footer rhythm-match. Two defects, diagnosed against real browser
// screenshots (not this test file): the rail branch's `@container/footer`
// root is a FLEX CHILD of the rail's footer strip, and `container-type:
// inline-size` (what `@container` compiles to) zeroes an element's intrinsic
// inline-size contribution — a flex child's auto width IS its intrinsic
// content size, so without `w-full` this div computes to ~0 wide and the
// `@max-[9rem]/footer:` variants apply ALWAYS, even fully expanded. Separately,
// the collapsed trigger must land on the same 44px box the collapsed nav rows
// use (`mx-auto w-11`), not float free at whatever size the avatar chip forces.

describe("account footer — trigger geometry (3a)", () => {
  it("rail branch: the @container/footer root carries w-full — without it, inline-size containment zeroes the container's measured width and the name hides even when expanded", () => {
    render(<AccountFooter viewer={STUDENT} surface="rail" />);

    const root = document.querySelector(
      '[data-slot="account-footer"][data-variant="rail"]',
    );
    expect(root).not.toBeNull();
    expect(root!.className).toMatch(/\bw-full\b/);
  });

  it("the trigger reuses the collapsed nav row's exact 44px box in its narrow state", () => {
    render(<AccountFooter viewer={STUDENT} surface="rail" />);

    const trigger = screen.getByRole("button", { name: /เมนูบัญชี/ });
    expect(trigger.className).toMatch(/@max-\[9rem\]\/footer:w-11\b/);
    expect(trigger.className).toMatch(/@max-\[9rem\]\/footer:mx-auto\b/);
  });

  // drawer branch: its container is a normal block child (width:auto fills
  // fine) — it does not need w-full, so no assertion is added for it here.
});
