// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// N00 shell — RTL coverage for the desktop sidebar, the phone tab bar and the
// top bar. Mirrors the mocking idiom in course-player.test.tsx: mock
// next/navigation (usePathname for the active-link logic, useRouter because
// NavAuth and the search palette call it) and @/features/auth/client's
// useSession/signOut so the embedded <NavAuth /> renders its signed-in branch
// without a real better-auth round-trip.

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
import { AppTopbar } from "./app-topbar";
import { pageTitleFor } from "./nav-items";
import { TabBar } from "./tab-bar";

describe("AppSidebar (desktop)", () => {
  beforeEach(() => {
    mockPathname = "/";
    window.localStorage.clear();
  });

  it("renders the core nav links", () => {
    render(<AppSidebar isStaff={false} />);
    const nav = screen.getByRole("navigation", { name: "Main" });

    expect(within(nav).getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    expect(within(nav).getByRole("link", { name: "My courses" })).toHaveAttribute("href", "/courses");
    expect(within(nav).getByRole("link", { name: "Account" })).toHaveAttribute("href", "/account");
  });

  it("hides the Admin link when the user is not staff", () => {
    render(<AppSidebar isStaff={false} />);

    expect(screen.queryByRole("link", { name: /admin/i })).not.toBeInTheDocument();
  });

  it("shows the Admin link when the user is staff", () => {
    render(<AppSidebar isStaff />);

    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
  });

  it("marks My courses as current and Home as not current on /courses", () => {
    mockPathname = "/courses";
    render(<AppSidebar isStaff={false} />);

    expect(screen.getByRole("link", { name: "My courses" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  });

  it("marks Home as current on /", () => {
    render(<AppSidebar isStaff={false} />);

    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  });

  it("keeps My courses current on a nested course route, never Home", () => {
    mockPathname = "/courses/some-slug";
    render(<AppSidebar isStaff={false} />);

    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "My courses" })).toHaveAttribute("aria-current", "page");
  });

  it("slides the indicator to the active row (44px per row)", () => {
    mockPathname = "/account";
    render(<AppSidebar isStaff={false} />);

    expect(screen.getByTestId("nav-indicator").style.transform).toBe("translateY(88px)");
  });

  it("shows no indicator on a route outside the nav", () => {
    mockPathname = "/watch/abc";
    render(<AppSidebar isStaff={false} />);

    expect(screen.queryByTestId("nav-indicator")).not.toBeInTheDocument();
  });

  it("is hidden below md — phones use the tab bar instead", () => {
    render(<AppSidebar isStaff={false} />);

    const aside = screen.getByTestId("app-sidebar");
    expect(aside.className).toEqual(expect.stringContaining("hidden"));
    expect(aside.className).toEqual(expect.stringContaining("md:flex"));
  });

  it("toggles the collapse state via the Collapse button", () => {
    render(<AppSidebar isStaff={false} />);

    const toggle = screen.getByRole("button", { name: /collapse sidebar/i });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(toggle);

    expect(screen.getByRole("button", { name: /expand sidebar/i })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByTestId("app-sidebar")).toHaveAttribute("data-collapsed", "true");
  });

  it("keeps each link named by aria-label once collapsed to the icon rail", () => {
    render(<AppSidebar isStaff={false} />);
    fireEvent.click(screen.getByRole("button", { name: /collapse sidebar/i }));

    expect(screen.getByRole("link", { name: "My courses" })).toHaveAttribute("aria-label", "My courses");
    expect(screen.queryByText("Collapse")).not.toBeInTheDocument();
  });

  it("persists the collapsed state to localStorage and restores it on remount", () => {
    const { unmount } = render(<AppSidebar isStaff={false} />);
    fireEvent.click(screen.getByRole("button", { name: /collapse sidebar/i }));
    unmount();

    render(<AppSidebar isStaff={false} />);
    expect(screen.getByRole("button", { name: /expand sidebar/i })).toHaveAttribute("aria-expanded", "false");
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
    render(<AppSidebar isStaff={false} />);

    fireEvent.click(screen.getByRole("button", { name: /collapse sidebar/i }));

    expect(window.localStorage.getItem("app-sidebar-collapsed")).toBe("1");
  });

  it("does not crash and defaults to expanded when localStorage.getItem throws", () => {
    const getItemSpy = vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    render(<AppSidebar isStaff={false} />);

    expect(screen.getByRole("button", { name: /collapse sidebar/i })).toBeInTheDocument();

    getItemSpy.mockRestore();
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

  it("shows the brand linking home", () => {
    render(<AppSidebar isStaff={false} />);

    expect(within(screen.getByTestId("app-sidebar")).getByText("Courses").closest("a")).toHaveAttribute("href", "/");
  });
});

describe("TabBar (phone)", () => {
  beforeEach(() => {
    mockPathname = "/";
  });

  it("renders Home, Courses and Account tabs, md:hidden", () => {
    render(<TabBar isStaff={false} />);
    const bar = screen.getByTestId("tab-bar");

    expect(within(bar).getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    expect(within(bar).getByRole("link", { name: "Courses" })).toHaveAttribute("href", "/courses");
    expect(within(bar).getByRole("link", { name: "Account" })).toHaveAttribute("href", "/account");
    expect(within(bar).queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
    expect(bar.className).toEqual(expect.stringContaining("md:hidden"));
  });

  it("adds an Admin tab for staff", () => {
    render(<TabBar isStaff />);

    expect(within(screen.getByTestId("tab-bar")).getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
  });

  it("marks the current tab", () => {
    mockPathname = "/account/change-password";
    render(<TabBar isStaff={false} />);
    const bar = screen.getByTestId("tab-bar");

    expect(within(bar).getByRole("link", { name: "Account" })).toHaveAttribute("aria-current", "page");
    expect(within(bar).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  });

  it("is pinned to the bottom edge", () => {
    render(<TabBar isStaff={false} />);
    const bar = screen.getByTestId("tab-bar");

    expect(bar.className).toEqual(expect.stringContaining("fixed"));
    expect(bar.className).toEqual(expect.stringContaining("bottom-0"));
  });

  it("is not rendered on /watch, where the player owns the bottom of the screen", () => {
    mockPathname = "/watch/abc";
    render(<TabBar isStaff={false} />);

    expect(screen.queryByTestId("tab-bar")).not.toBeInTheDocument();
  });
});

describe("AppTopbar", () => {
  beforeEach(() => {
    mockPathname = "/";
    mockRouterPush.mockClear();
  });

  it("is a sticky, pinned header", () => {
    render(<AppTopbar isStaff={false} courses={[]} />);
    const bar = screen.getByTestId("app-topbar");

    expect(bar.className).toEqual(expect.stringContaining("sticky"));
    expect(bar.className).toEqual(expect.stringContaining("top-0"));
  });

  it("shows the current page's name", () => {
    mockPathname = "/courses";
    render(<AppTopbar isStaff={false} courses={[]} />);

    expect(within(screen.getByTestId("app-topbar")).getByText("My courses")).toBeInTheDocument();
  });

  it("carries the search trigger and the account menu", () => {
    render(<AppTopbar isStaff={false} courses={[]} />);

    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /account menu/i })).toBeInTheDocument();
  });

  it("opens the search palette and filters pages and courses", async () => {
    render(
      <AppTopbar
        isStaff={false}
        courses={[
          { slug: "logic-m4", title: "ตรรกศาสตร์ ม.4" },
          { slug: "physics", title: "ฟิสิกส์พื้นฐาน" },
        ]}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Search" }));
    });

    const input = await screen.findByRole("combobox", { name: /search pages and courses/i });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining("Home"), expect.stringContaining("ตรรกศาสตร์ ม.4")]),
    );

    fireEvent.change(input, { target: { value: "ฟิสิกส์" } });
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent("ฟิสิกส์พื้นฐาน");

    fireEvent.keyDown(input, { key: "Enter" });
    expect(mockRouterPush).toHaveBeenCalledWith("/courses/physics");
  });

  it("toggles the palette with Ctrl+K", async () => {
    render(<AppTopbar isStaff={false} courses={[]} />);

    await act(async () => {
      fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    });

    expect(await screen.findByRole("combobox", { name: /search pages and courses/i })).toBeInTheDocument();
  });

  it("moves the highlight with the arrow keys", async () => {
    render(<AppTopbar isStaff={false} courses={[]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Search" }));
    });
    const input = await screen.findByRole("combobox", { name: /search pages and courses/i });

    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    // Wraps from the first entry to the last.
    const all = screen.getAllByRole("option");
    expect(all[all.length - 1]).toHaveAttribute("aria-selected", "true");
  });
});

describe("pageTitleFor", () => {
  it.each([
    ["/", "Home"],
    ["/courses", "My courses"],
    ["/courses/logic-m4", "Course"],
    ["/account", "Account"],
    ["/account/change-password", "Change password"],
    ["/admin/courses/abc", "Admin"],
    ["/watch/abc", "Lesson"],
  ])("%s → %s", (path, title) => {
    expect(pageTitleFor(path)).toBe(title);
  });
});
