// @vitest-environment jsdom
//
// CONTRACT tests for AppSidebar — the half of the old 31-test suite that
// survives ANY redesign.
//
// Why this file exists (Q4). The original suite mixed real behaviour with
// design wearing a behaviour costume: "full-viewport opaque panel, not a w-60
// sidebar", "no dimming backdrop", "sticky pinned header", "toggles via the
// desktop collapse button". Freezing all 31 would make three genuinely
// different design directions impossible to build — the redesign process's
// own stated failure condition. Those assertions now live in
// app-sidebar.design-lock.test.tsx and are expected to DIE with the current
// design. These do not.
//
// The rule for adding here: could a completely different sidebar — a railless
// one, a bottom-tab one, an overlay one — still be correct while failing this
// assertion? If yes, it belongs in the design-lock file instead.
//
// Two contract seams a variant must honour, because intent has to stay
// assertable without prescribing a mechanism:
//   - data-testid="mobile-disclosure" on whatever dismissible mobile surface
//     the variant uses (drawer, sheet, overlay, popover), with
//     data-state="open|closed".
//   - data-testid="app-sidebar-desktop" on the desktop presentation, with
//     data-yielded="true" while the viewer is watching. See the /watch block.
//
// This file was TABLE-DRIVEN over four candidates (the shipped sidebar plus the
// three design directions in ./variants) while the redesign was choosing between
// them. The pick is made — the winner is direction A with C's toggle placement,
// it now IS app-sidebar.tsx, and the variants are deleted. So the table is gone
// and these assertions run against the one surviving component.
//
// What does NOT change with the table: every assertion here survived the
// redesign untouched, which is the evidence that they were contract and not
// design. Keep them that way. The rule for adding one is still the question at
// the top of this comment — could a completely different sidebar still be
// correct while failing it?

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockRouterRefresh = vi.fn();
let mockPathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ refresh: mockRouterRefresh }),
}));

const mockSignOut = vi.fn();

// No useSession export, on purpose: the sidebar's account footer must render
// from server-resolved props (Q5). If it reaches for a client session hook
// again, these renders throw instead of quietly passing.
vi.mock("@/features/auth/client", () => ({
  signOut: () => mockSignOut(),
}));

import { AppSidebar } from "./app-sidebar";
import type { SidebarViewer } from "./viewer";

const VIEWER: SidebarViewer = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  role: "student",
};

describe("AppSidebar — contract", () => {
  const Sidebar = AppSidebar;

  function renderSidebar(isStaff = false) {
    return render(<Sidebar isStaff={isStaff} viewer={VIEWER} />);
  }

  beforeEach(() => {
    mockPathname = "/";
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  // ── The nav item set ──

  describe("nav items", () => {
    it("renders the core destinations with their hrefs", () => {
      renderSidebar();

      expect(screen.getAllByRole("link", { name: /หน้าหลัก/ })[0]).toHaveAttribute("href", "/");
      expect(screen.getAllByRole("link", { name: /คอร์สของฉัน/ })[0]).toHaveAttribute(
        "href",
        "/courses",
      );
      expect(screen.getAllByRole("link", { name: /บัญชี/ })[0]).toHaveAttribute("href", "/account");
    });

    it("hides Admin from a non-staff viewer", () => {
      renderSidebar(false);

      expect(screen.queryByRole("link", { name: /ผู้ดูแลระบบ/ })).not.toBeInTheDocument();
    });

    it("shows Admin to a staff viewer", () => {
      renderSidebar(true);

      expect(screen.getAllByRole("link", { name: /ผู้ดูแลระบบ/ })[0]).toHaveAttribute(
        "href",
        "/admin",
      );
    });
  });

  // ── Active-route marking ──
  //
  // "/" is exact-match (otherwise every route would highlight it); everything
  // else is exact-or-prefix so nested routes still mark their section.

  describe("active route", () => {
    it("marks the current section with aria-current=page", () => {
      mockPathname = "/courses";
      renderSidebar();

      for (const link of screen.getAllByRole("link", { name: /คอร์สของฉัน/ })) {
        expect(link).toHaveAttribute("aria-current", "page");
      }
    });

    it("marks home on / and nothing else", () => {
      mockPathname = "/";
      renderSidebar();

      for (const link of screen.getAllByRole("link", { name: /หน้าหลัก/ })) {
        expect(link).toHaveAttribute("aria-current", "page");
      }
      for (const link of screen.getAllByRole("link", { name: /คอร์สของฉัน/ })) {
        expect(link).not.toHaveAttribute("aria-current");
      }
    });

    it("does not mark home on a nested route — / is exact-match only", () => {
      mockPathname = "/courses/some-slug";
      renderSidebar();

      for (const link of screen.getAllByRole("link", { name: /หน้าหลัก/ })) {
        expect(link).not.toHaveAttribute("aria-current");
      }
    });

    it("marks a section from its nested route — prefix-match everywhere but /", () => {
      mockPathname = "/courses/some-slug";
      renderSidebar();

      for (const link of screen.getAllByRole("link", { name: /คอร์สของฉัน/ })) {
        expect(link).toHaveAttribute("aria-current", "page");
      }
    });
  });

  // ── Thai accessible names ──
  //
  // Q2's rider: the labels going Thai is not enough on its own. The document
  // is lang="th", so an English accessible name is read out with Thai
  // pronunciation — a Thai-first app with English aria-labels is WORSE than
  // one with no lang at all.

  describe("Thai accessible names", () => {
    it("names every nav destination in Thai", () => {
      renderSidebar(true);

      const THAI = /^[฀-๿\s]+$/;
      for (const link of screen.getAllByRole("link")) {
        expect(
          link.textContent?.trim() || link.getAttribute("aria-label") || "",
          `Nav link "${link.getAttribute("href")}" has a non-Thai accessible name.`,
        ).toMatch(THAI);
      }
    });

    it("names the mobile disclosure toggle in Thai", () => {
      renderSidebar();

      expect(screen.getByRole("button", { name: /เปิดเมนู/ })).toBeInTheDocument();
    });
  });

  // ── The mobile disclosure ──
  //
  // A dismissible mobile surface must exist and be dismissible. WHAT it is —
  // full-viewport panel, slide-in drawer, sheet, overlay — is design-lock.

  describe("mobile disclosure", () => {
    afterEach(() => {
      // Guard against a leaked scroll lock failing an unrelated test below.
      document.body.style.overflow = "";
    });

    it("opens from a toggle and reports its state", () => {
      renderSidebar();

      const toggle = screen.getByRole("button", { name: /เปิดเมนู/ });
      expect(toggle).toHaveAttribute("aria-expanded", "false");

      fireEvent.click(toggle);

      expect(screen.getByTestId("mobile-disclosure")).toHaveAttribute("data-state", "open");
    });

    it("is inert when closed and interactive when open", () => {
      renderSidebar();

      const disclosure = screen.getByTestId("mobile-disclosure");
      expect(disclosure.hasAttribute("inert")).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: /เปิดเมนู/ }));
      expect(disclosure.hasAttribute("inert")).toBe(false);
    });

    it("closes on Escape", () => {
      renderSidebar();

      fireEvent.click(screen.getByRole("button", { name: /เปิดเมนู/ }));
      fireEvent.keyDown(document, { key: "Escape" });

      expect(screen.getByTestId("mobile-disclosure")).toHaveAttribute("data-state", "closed");
    });

    it("locks body scroll while open and restores it on close", () => {
      renderSidebar();
      expect(document.body.style.overflow).not.toBe("hidden");

      fireEvent.click(screen.getByRole("button", { name: /เปิดเมนู/ }));
      expect(document.body.style.overflow).toBe("hidden");

      fireEvent.keyDown(document, { key: "Escape" });
      expect(document.body.style.overflow).toBe("");
    });

    it("offers a dismiss affordance inside the surface itself", () => {
      renderSidebar();

      fireEvent.click(screen.getByRole("button", { name: /เปิดเมนู/ }));

      const disclosure = screen.getByTestId("mobile-disclosure");
      fireEvent.click(within(disclosure).getByRole("button", { name: /ปิดเมนู/ }));

      expect(disclosure).toHaveAttribute("data-state", "closed");
    });
  });

  // ── Android hardware Back ──
  //
  // The native shell maps hardware Back to history.back(). Opening the
  // disclosure pushes a synthetic entry so Back dismisses the menu instead of
  // navigating away from the page underneath it. The "exactly once" assertions
  // are the real contract: the failure mode is an infinite loop (a
  // popstate-driven close that itself calls history.back()) or a stray back
  // nav racing a forward navigation.

  describe("Android hardware Back", () => {
    it("pushes a history entry on open, and a popstate closes the surface", () => {
      const pushStateSpy = vi.spyOn(window.history, "pushState");
      renderSidebar();

      fireEvent.click(screen.getByRole("button", { name: /เปิดเมนู/ }));
      expect(pushStateSpy).toHaveBeenCalledTimes(1);

      fireEvent(window, new PopStateEvent("popstate"));

      expect(screen.getByTestId("mobile-disclosure")).toHaveAttribute("data-state", "closed");
      pushStateSpy.mockRestore();
    });

    it("does not call history.back() again after a popstate close — no loop", () => {
      const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
      renderSidebar();

      fireEvent.click(screen.getByRole("button", { name: /เปิดเมนู/ }));
      fireEvent(window, new PopStateEvent("popstate"));

      expect(backSpy).not.toHaveBeenCalled();
      backSpy.mockRestore();
    });

    it("pops the synthetic entry exactly once on an in-place dismiss", () => {
      const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
      renderSidebar();

      fireEvent.click(screen.getByRole("button", { name: /เปิดเมนู/ }));
      fireEvent.keyDown(document, { key: "Escape" });

      expect(backSpy).toHaveBeenCalledTimes(1);
      backSpy.mockRestore();
    });

    it("does not fire a stray back nav when a nav tap navigates forward", () => {
      // Nav taps navigate with `replace`, overwriting the synthetic entry — so
      // the cleanup must NOT also pop it, or it races the navigation.
      const backSpy = vi.spyOn(window.history, "back").mockImplementation(() => {});
      const swallowNav = (e: Event) => e.preventDefault();
      document.addEventListener("click", swallowNav, true);
      renderSidebar();

      fireEvent.click(screen.getByRole("button", { name: /เปิดเมนู/ }));
      const disclosure = screen.getByTestId("mobile-disclosure");
      fireEvent.click(within(disclosure).getByRole("link", { name: /คอร์สของฉัน/ }));

      expect(disclosure).toHaveAttribute("data-state", "closed");
      expect(backSpy).not.toHaveBeenCalled();

      document.removeEventListener("click", swallowNav, true);
      backSpy.mockRestore();
    });
  });

  // ── The account affordance ──

  describe("account affordance", () => {
    it("renders inside the sidebar", () => {
      renderSidebar();

      expect(screen.getAllByRole("button", { name: /เมนูบัญชี/ })[0]).toBeInTheDocument();
    });

    it("signs out", async () => {
      renderSidebar();

      // Reveal, then exit — named by their Thai accessible names and nothing
      // else. This deliberately does not care whether the exit is a menuitem, a
      // card button, or a sheet button: that is the account footer's design to
      // make, and this assertion outlived one such change already (the footer
      // was a Base UI Menu when this was written; it is a popover card and a
      // bottom sheet now, and the test did not have to move).
      fireEvent.click(screen.getAllByRole("button", { name: /เมนูบัญชี/ })[0]);
      fireEvent.click(screen.getAllByRole("button", { name: /ออกจากระบบ/ })[0]);

      await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    });
  });

  // ── Watching yields the screen ──
  //
  // Q4: the INTENT is contract, the mechanism is design-lock. The intent has
  // two halves, and both are assertable without knowing whether a rail exists:
  //   1. watching yields maximum screen;
  //   2. that yielding is NEVER persisted as a preference — it is a response
  //      to where you are, not a choice you made.
  //
  // A railless variant honours this trivially (always yielded) and still
  // passes. The data-yielded seam is what keeps (1) assertable across designs.

  describe("watching yields the screen", () => {
    it("yields on a watch route even when the stored preference says otherwise", () => {
      window.localStorage.setItem("app-sidebar-collapsed", "0");
      mockPathname = "/watch/abc";
      renderSidebar();

      expect(screen.getByTestId("app-sidebar-desktop")).toHaveAttribute("data-yielded", "true");
    });

    it("does not yield on a normal route", () => {
      mockPathname = "/";
      renderSidebar();

      expect(screen.getByTestId("app-sidebar-desktop")).toHaveAttribute("data-yielded", "false");
    });

    it("never persists the on-watch state as a preference", () => {
      mockPathname = "/watch/abc";
      renderSidebar();

      // Whatever the variant offers to un-yield while watching, using it must
      // not write a preference.
      const toggle = screen.queryByRole("button", { name: /ขยายแถบเมนู|ย่อแถบเมนู/ });
      if (toggle) fireEvent.click(toggle);

      expect(window.localStorage.getItem("app-sidebar-collapsed")).toBeNull();
    });

    it("restores the viewer's real preference after leaving watch", () => {
      window.localStorage.setItem("app-sidebar-collapsed", "0");
      mockPathname = "/watch/abc";
      const { rerender } = render(<Sidebar isStaff={false} viewer={VIEWER} />);

      expect(screen.getByTestId("app-sidebar-desktop")).toHaveAttribute("data-yielded", "true");

      mockPathname = "/";
      rerender(<Sidebar isStaff={false} viewer={VIEWER} />);

      expect(screen.getByTestId("app-sidebar-desktop")).toHaveAttribute("data-yielded", "false");
    });

    it("survives a blocked localStorage without crashing", () => {
      mockPathname = "/";
      const getItemSpy = vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
        throw new Error("blocked");
      });

      expect(() => renderSidebar()).not.toThrow();

      getItemSpy.mockRestore();
    });
  });
});
