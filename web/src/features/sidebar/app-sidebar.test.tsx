// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// T3 — RTL coverage for the collapsible left sidebar written first (TDD red).
// Mirrors the mocking idiom in course-player.test.tsx: mock next/navigation
// (usePathname for the active-link logic here, useRouter because NavAuth
// calls it on sign-out) and @/features/auth/client's useSession/signOut so
// the embedded <NavAuth /> renders its signed-in branch without a real
// better-auth round-trip.

const mockRouterPush = vi.fn();
const mockRouterRefresh = vi.fn();
let mockPathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockRouterPush, refresh: mockRouterRefresh }),
}));

vi.mock("@/features/auth/client", () => ({
  useSession: () => ({
    data: {
      user: { name: "Ada Lovelace", email: "ada@example.com" },
    },
    isPending: false,
  }),
  signOut: vi.fn(),
}));

import { AppSidebar } from "./app-sidebar";

describe("AppSidebar", () => {
  beforeEach(() => {
    mockPathname = "/";
    window.localStorage.clear();
  });

  it("renders the core nav links", () => {
    render(<AppSidebar isStaff={false} />);

    expect(screen.getAllByRole("link", { name: /dashboard/i })[0]).toHaveAttribute("href", "/");
    expect(screen.getAllByRole("link", { name: /my courses/i })[0]).toHaveAttribute("href", "/courses");
    expect(screen.getAllByRole("link", { name: /account/i })[0]).toHaveAttribute("href", "/account");
  });

  it("hides the Admin link when the user is not staff", () => {
    render(<AppSidebar isStaff={false} />);

    expect(screen.queryByRole("link", { name: /admin/i })).not.toBeInTheDocument();
  });

  it("shows the Admin link when the user is staff", () => {
    render(<AppSidebar isStaff />);

    expect(screen.getAllByRole("link", { name: /admin/i })[0]).toHaveAttribute("href", "/admin");
  });

  it("marks My Courses as current and Dashboard as not current on /courses", () => {
    mockPathname = "/courses";
    render(<AppSidebar isStaff={false} />);

    const dashboardLinks = screen.getAllByRole("link", { name: /dashboard/i });
    const coursesLinks = screen.getAllByRole("link", { name: /my courses/i });

    for (const link of coursesLinks) {
      expect(link).toHaveAttribute("aria-current", "page");
    }
    for (const link of dashboardLinks) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("marks Dashboard as current on /", () => {
    mockPathname = "/";
    render(<AppSidebar isStaff={false} />);

    const dashboardLinks = screen.getAllByRole("link", { name: /dashboard/i });
    for (const link of dashboardLinks) {
      expect(link).toHaveAttribute("aria-current", "page");
    }
  });

  it("does not mark Dashboard current on unrelated nested routes", () => {
    mockPathname = "/courses/some-slug";
    render(<AppSidebar isStaff={false} />);

    const dashboardLinks = screen.getAllByRole("link", { name: /dashboard/i });
    for (const link of dashboardLinks) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("toggles the collapse state via the desktop collapse button", () => {
    render(<AppSidebar isStaff={false} />);

    const toggle = screen.getByRole("button", { name: /collapse sidebar/i });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(toggle);

    expect(screen.getByRole("button", { name: /expand sidebar/i })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("persists the collapsed state to localStorage and restores it on remount", () => {
    const { unmount } = render(<AppSidebar isStaff={false} />);
    fireEvent.click(screen.getByRole("button", { name: /collapse sidebar/i }));
    unmount();

    render(<AppSidebar isStaff={false} />);
    expect(screen.getByRole("button", { name: /expand sidebar/i })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("opens the mobile drawer via the hamburger button and closes it via the backdrop", () => {
    render(<AppSidebar isStaff={false} />);

    const hamburger = screen.getByRole("button", { name: /open menu/i });
    expect(hamburger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(hamburger);
    expect(screen.getByRole("button", { name: /close menu/i })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    const backdrop = screen.getByTestId("sidebar-mobile-backdrop");
    fireEvent.click(backdrop);

    expect(screen.getByRole("button", { name: /open menu/i })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("renders the embedded NavAuth account affordance", () => {
    render(<AppSidebar isStaff={false} />);

    expect(screen.getAllByRole("button", { name: /account menu/i })[0]).toBeInTheDocument();
  });

  it("defaults to collapsed on /watch routes, overriding an expanded global pref", () => {
    window.localStorage.setItem("app-sidebar-collapsed", "0");
    mockPathname = "/watch/abc";
    render(<AppSidebar isStaff={false} />);

    expect(screen.getByRole("button", { name: /expand sidebar/i })).toBeInTheDocument();
  });

  it("does not persist an on-watch expansion to localStorage", () => {
    mockPathname = "/watch/abc";
    render(<AppSidebar isStaff={false} />);

    fireEvent.click(screen.getByRole("button", { name: /expand sidebar/i }));

    expect(screen.getByRole("button", { name: /collapse sidebar/i })).toBeInTheDocument();
    expect(window.localStorage.getItem("app-sidebar-collapsed")).toBeNull();
  });

  it("still persists the collapsed state on non-watch routes", () => {
    mockPathname = "/";
    render(<AppSidebar isStaff={false} />);

    fireEvent.click(screen.getByRole("button", { name: /collapse sidebar/i }));

    expect(window.localStorage.getItem("app-sidebar-collapsed")).toBe("1");
  });

  it("does not crash and defaults to expanded when localStorage.getItem throws", () => {
    mockPathname = "/";
    const getItemSpy = vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    render(<AppSidebar isStaff={false} />);

    expect(screen.getByRole("button", { name: /collapse sidebar/i })).toBeInTheDocument();

    getItemSpy.mockRestore();
  });

  it("renders the mobile top bar as a sticky, pinned header", () => {
    render(<AppSidebar isStaff={false} />);

    const topBar = screen.getByTestId("sidebar-mobile-topbar");
    expect(topBar.className).toEqual(expect.stringContaining("sticky"));
    expect(topBar.className).toEqual(expect.stringContaining("top-0"));
  });

  it("shows the app's short name next to the hamburger in the mobile top bar", () => {
    render(<AppSidebar isStaff={false} />);

    const topBar = screen.getByTestId("sidebar-mobile-topbar");
    expect(within(topBar).getByText("Courses")).toBeInTheDocument();
  });

  it("restores the persisted preference after leaving /watch", () => {
    window.localStorage.setItem("app-sidebar-collapsed", "0");
    mockPathname = "/watch/abc";
    const { rerender } = render(<AppSidebar isStaff={false} />);

    expect(screen.getByRole("button", { name: /expand sidebar/i })).toBeInTheDocument();

    mockPathname = "/";
    rerender(<AppSidebar isStaff={false} />);

    expect(screen.getByRole("button", { name: /collapse sidebar/i })).toBeInTheDocument();
  });

  // H4 — mobile drawer a11y: inert-when-closed, Escape-to-close, body-scroll
  // lock. Mirrors bottom-sheet.test.tsx's BS5/BS7 assertion patterns.
  describe("mobile drawer accessibility (H4)", () => {
    afterEach(() => {
      // Guard against a leaked lock failing an unrelated test below.
      document.body.style.overflow = "";
    });

    it("the drawer is inert when closed and not inert when open", () => {
      render(<AppSidebar isStaff={false} />);

      const drawer = screen.getByTestId("mobile-drawer");
      expect(drawer.hasAttribute("inert")).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: /open menu/i }));
      expect(drawer.hasAttribute("inert")).toBe(false);
    });

    it("pressing Escape while open closes the drawer", () => {
      render(<AppSidebar isStaff={false} />);

      fireEvent.click(screen.getByRole("button", { name: /open menu/i }));
      expect(screen.getByTestId("mobile-drawer")).toHaveAttribute("data-state", "open");

      fireEvent.keyDown(document, { key: "Escape" });

      expect(screen.getByTestId("mobile-drawer")).toHaveAttribute("data-state", "closed");
      expect(screen.getByRole("button", { name: /open menu/i })).toHaveAttribute(
        "aria-expanded",
        "false",
      );
    });

    it("does not close on Escape while already closed", () => {
      render(<AppSidebar isStaff={false} />);

      fireEvent.keyDown(document, { key: "Escape" });

      expect(screen.getByTestId("mobile-drawer")).toHaveAttribute("data-state", "closed");
    });

    it("locks body scroll while open and restores it on close", () => {
      render(<AppSidebar isStaff={false} />);
      expect(document.body.style.overflow).not.toBe("hidden");

      fireEvent.click(screen.getByRole("button", { name: /open menu/i }));
      expect(document.body.style.overflow).toBe("hidden");

      fireEvent.click(screen.getByRole("button", { name: /close menu/i }));
      expect(document.body.style.overflow).toBe("");
    });
  });
});
