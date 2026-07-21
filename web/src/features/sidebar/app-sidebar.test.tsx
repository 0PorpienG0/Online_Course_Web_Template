// @vitest-environment jsdom
//
// BEHAVIOURAL tests for AppSidebar — direction A ("ดัชนี" / The Index) with
// C's collapse-toggle placement (4a), now the shipped component.
//
// These are NOT the contract — app-sidebar.contract.test.tsx is, and it runs
// table-driven over every candidate including this one. This file tests what
// A specifically adds or does differently (promoted from
// variants/app-sidebar-variants.test.tsx, A-only — the B/C blocks in that
// file die with it), plus the toggle-in-header behaviour 4a introduced.
//
// Rule for this file: never pixel-exact. Assert on rendered structure, on
// state seams (data-active / data-surface), and on the design-system floors
// this component measurably fixed — never a width, a padding, or an offset.

import { fireEvent, render, screen, within } from "@testing-library/react";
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
import { BRAND_PLACEHOLDER } from "./shell";
import type { SidebarViewer } from "./viewer";

const VIEWER: SidebarViewer = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  role: "student",
};

function resetPathAndStorage(path = "/") {
  mockPathname = path;
  window.localStorage.clear();
  document.body.style.overflow = "";
}

// ── The design-system floors this direction was built to fix ──

describe("AppSidebar — design-system floors", () => {
  beforeEach(() => resetPathAndStorage());

  it("marks the current destination with a rendered mark that inactive ones never carry", () => {
    mockPathname = "/courses";
    const { container } = render(<AppSidebar isStaff viewer={VIEWER} />);

    const active = [...container.querySelectorAll('[data-active="true"]')];
    const inactive = [...container.querySelectorAll('[data-active="false"]')];

    expect(active.length).toBeGreaterThan(0);
    expect(inactive.length).toBeGreaterThan(0);

    for (const link of active) {
      expect(
        link.querySelector('[data-testid="nav-active-mark"]'),
        "an active destination must carry a rendered active mark",
      ).not.toBeNull();
    }
    for (const link of inactive) {
      expect(
        link.querySelector('[data-testid="nav-active-mark"]'),
        "an inactive destination must never carry the active mark",
      ).toBeNull();
    }
  });

  // The live bug this replaces: active was `bg-muted text-foreground` and
  // inactive hover was `hover:bg-muted hover:text-foreground` — byte-identical.
  // Hover impersonated current-page. Two independent guarantees kill it: the
  // mark above is a rendered ELEMENT (hover cannot render one), and no hover
  // utility anywhere may reach for ember.
  it("never lets a hover state reach for ember — hover cannot impersonate active", () => {
    mockPathname = "/courses";
    const { container } = render(<AppSidebar isStaff viewer={VIEWER} />);

    const offenders = [...container.querySelectorAll("[data-nav-target]")]
      .map((el) => el.className)
      .filter((cls) => typeof cls === "string" && /hover:[^\s]*ember/.test(cls));

    expect(offenders).toEqual([]);
  });

  it("gives every control it owns a >=44px hit area", () => {
    const { container } = render(<AppSidebar isStaff viewer={VIEWER} />);

    const targets = [...container.querySelectorAll("[data-nav-target]")];
    expect(targets.length).toBeGreaterThan(0);

    const undersized = targets
      .filter((el) => !/\b(min-h-11|h-11|size-11|min-h-14|h-14|size-14|min-h-16|h-16)\b/.test(el.className))
      .map((el) => el.getAttribute("data-nav-target"));

    expect(
      undersized,
      "DESIGN.md's touch-target floor is 44px; every one of these was 36px before the redesign",
    ).toEqual([]);
  });

  it("surfaces the viewer's role, which the plain sidebar resolved and discarded", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    expect(screen.getAllByText("นักเรียน").length).toBeGreaterThan(0);
  });

  it("names its mobile surface, so the direction is legible from the DOM", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    expect(screen.getByTestId("mobile-disclosure")).toHaveAttribute("data-surface");
  });
});

// ── A's own premise: the rail is PAGE; activeness is typographic, not a fill ──

describe("AppSidebar — Index premise", () => {
  beforeEach(() => resetPathAndStorage());

  it("expresses activeness with no fill at all — a rail bar and an ember-ink label", () => {
    mockPathname = "/courses";
    const { container } = render(<AppSidebar isStaff viewer={VIEWER} />);

    for (const link of container.querySelectorAll('[data-active="true"]')) {
      expect(
        /\bbg-/.test(link.className),
        "A's active state is typographic: it must not paint a fill (that is what hover does)",
      ).toBe(false);
    }
  });

  it("groups the staff destination under its own Thai section kicker", () => {
    render(<AppSidebar isStaff viewer={VIEWER} />);

    expect(screen.getAllByText("ผู้ดูแล").length).toBeGreaterThan(0);
  });

  it("shows no staff section to a student", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    expect(screen.queryByText("ผู้ดูแล")).not.toBeInTheDocument();
  });

  // 6a REVERSES the earlier inset-drawer pick: the drawer is now TRUE
  // full-screen, so there is no "outside" left to dim — dismissal stays via
  // the close (X) button, Back, and Escape, all already wired by
  // useMobileDisclosure. No backdrop element exists at all.
  it("uses a full-screen slide-in drawer with no dimming backdrop", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const drawer = screen.getByTestId("mobile-disclosure");
    expect(drawer).toHaveAttribute("data-surface", "drawer");
    expect(drawer.className).toMatch(/\binset-0\b/);
    expect(drawer.className).toMatch(/\bw-full\b/);
    expect(drawer.className).not.toMatch(/\bborder-r\b/);
    // Still slides in from off-screen when closed.
    expect(drawer.className).toMatch(/-translate-x-full/);

    expect(screen.queryByTestId("variant-backdrop")).not.toBeInTheDocument();
  });
});

// ── 4a: the collapse toggle moved into the header — it must survive collapse ──
//
// A naive move breaks the rail permanently: A's header used to go `sr-only`
// as a whole when collapsed, so a toggle living inside it would vanish along
// with the brand/role, and a collapsed rail could never be re-expanded. These
// assert the fix — brand/role hide, the toggle does not — rather than any
// particular class name.

describe("AppSidebar — collapse toggle lives in the header", () => {
  beforeEach(() => resetPathAndStorage());

  it("keeps the toggle reachable and out of sr-only even when the rail starts collapsed", () => {
    mockPathname = "/watch/abc";
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const toggle = within(desktop).getByRole("button", { name: /ขยายแถบเมนู/ });

    expect(toggle).toBeInTheDocument();
    expect(toggle.className).not.toMatch(/sr-only/);
  });

  // 1b superseded the sr-only hard-swap with the same kept-mounted
  // fade+slide engine the nav labels use (mirrors the 2b block below): the
  // brand/role block stays in the DOM in both states and is expressed via
  // aria-hidden + opacity, never via presence/absence.
  it("keeps the brand/role block mounted but aria-hidden + faded when collapsed, never sr-only", () => {
    mockPathname = "/watch/abc";
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const brand = within(desktop).getByText(BRAND_PLACEHOLDER);
    const block = brand.closest('[aria-hidden]');

    expect(block).not.toBeNull();
    expect(block).toHaveAttribute("aria-hidden", "true");
    expect(block?.className).not.toMatch(/\bsr-only\b/);
    expect(block?.className).toMatch(/\bopacity-0\b/);
  });

  it("expands the rail from the header toggle even while yielded on /watch", () => {
    mockPathname = "/watch/abc";
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    fireEvent.click(within(desktop).getByRole("button", { name: /ขยายแถบเมนู/ }));

    expect(within(desktop).getByRole("button", { name: /ย่อแถบเมนู/ })).toBeInTheDocument();
    const brand = within(desktop).getByText(BRAND_PLACEHOLDER);
    const block = brand.closest('[aria-hidden]');
    // Expanded: either no ancestor carries aria-hidden, or the nearest one
    // that does is explicitly "false" — never "true", and never sr-only.
    expect(block?.getAttribute("aria-hidden")).not.toBe("true");
    expect(brand.closest(".sr-only")).toBeNull();
  });

  it("does not duplicate the toggle at the foot of the rail — the header is its only home", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    expect(within(desktop).getAllByRole("button", { name: /ขยายแถบเมนู|ย่อแถบเมนู/ })).toHaveLength(1);
  });
});

// ── 9a: the Footer slot now receives which chrome it is mounted in ──

describe("AppSidebar — Footer surface prop", () => {
  beforeEach(() => resetPathAndStorage());

  it("tells the desktop rail's Footer instance surface=\"rail\"", () => {
    const seen: string[] = [];
    function ProbeFooter({ surface }: { viewer: SidebarViewer; surface: string }) {
      seen.push(surface);
      return <div data-testid="probe-footer">{surface}</div>;
    }

    render(<AppSidebar isStaff={false} viewer={VIEWER} Footer={ProbeFooter} />);

    expect(seen).toContain("rail");
  });

  it("tells the mobile drawer's Footer instance surface=\"drawer\"", () => {
    const seen: string[] = [];
    function ProbeFooter({ surface }: { viewer: SidebarViewer; surface: string }) {
      seen.push(surface);
      return <div data-testid="probe-footer">{surface}</div>;
    }

    render(<AppSidebar isStaff={false} viewer={VIEWER} Footer={ProbeFooter} />);

    expect(seen).toContain("drawer");
  });

  // The design-review boards under /kit are real routes so they render in the
  // real (app) shell, but they are review surfaces and must never be navigable.
  // NAV_ITEMS is module-private, so this asserts the invariant the only way a
  // consumer can see it: through what actually renders. The other nav source,
  // the admin registry, is guarded separately under app/(app)/kit.
  it.each([true, false])("renders no /kit link (isStaff=%s)", (isStaff) => {
    render(<AppSidebar isStaff={isStaff} viewer={VIEWER} />);

    for (const link of screen.getAllByRole("link")) {
      expect(link.getAttribute("href")?.startsWith("/kit")).toBe(false);
    }
  });
});

// ── 1a: the rail holds itself to the viewport ──
//
// This is NOT an incidental pixel: the rail is a `shrink-0` flex child of
// (app)/layout.tsx's `min-h-full flex-row`, so with no positioning of its own
// it stretches to the height of the whole SCROLLED PAGE, and flex-1 on the
// nav pushes the footer to the document's bottom rather than the viewport's.
// Locked fix 1a: the rail sticks itself to the viewport (`sticky top-0
// h-[100dvh]`) so the footer floors at the viewport bottom, and the nav
// scrolls internally (`overflow-y-auto`) instead of pushing the rail past
// the viewport. This is a structural/positioning contract of the design
// decision, not a raw pixel value — hence a design-lock assertion.

describe("AppSidebar — the rail holds itself to the viewport", () => {
  beforeEach(() => resetPathAndStorage());

  it("sticks the desktop rail to the viewport so its footer floors at the viewport bottom", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");

    expect(desktop.className).toMatch(/\bsticky\b/);
    expect(desktop.className).toMatch(/\btop-0\b/);
    // Not `\bh-\[100dvh\]\b`: a trailing `\b` can't anchor between the
    // closing `]` and the following space (neither side is a word char), so
    // it would never match regardless of the className — assert containment
    // instead of a boundary-based regex here.
    expect(desktop.className).toContain("h-[100dvh]");
  });

  it("lets an overflowing nav scroll inside the rail instead of off-screen", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const nav = within(desktop).getByRole("navigation");

    expect(nav.className).toMatch(/\boverflow-y-auto\b/);
  });
});

// ── 2b: nowrap + clip + choreographed reveal ──
//
// The bug: `railCollapsed` flips true→false at t=0 while the rail div is
// still mid width-tween (~64px), so a label that hard-swaps in at full width
// wraps onto a second line for the ~200ms the tween takes. Fix is two parts,
// asserted separately: (1) the row structurally cannot wrap — nowrap+clip on
// the Link is a static class-presence contract; (2) the label stays MOUNTED
// in both collapsed and expanded states (not `sr-only`) and is expressed via
// opacity/aria-hidden rather than presence/absence — a DOM-seam contract, not
// a motion-timing one (this file's rule: state seams, never raw pixels/timing).

describe("AppSidebar — labels never wrap; they reveal", () => {
  beforeEach(() => resetPathAndStorage());

  function accountLink(container: HTMLElement) {
    const link = container.querySelector('[data-nav-target="/account"]');
    if (!link) throw new Error("expected an /account nav link in this render");
    return link as HTMLElement;
  }

  function labelSpan(link: HTMLElement) {
    const spans = [...link.querySelectorAll("span")];
    const span = spans.find((s) => s.textContent === "บัญชี");
    if (!span) throw new Error("expected a label span reading บัญชี inside the nav link");
    return span;
  }

  it("never lets a nav row's label wrap — every row is nowrap + clipped", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    // Scope to actual nav destination Links (data-nav-target="/…"), not the
    // header's rail-collapse button — it also carries data-nav-target but is
    // not a renderNavRow row and was never in scope for this fix.
    const targets = [...desktop.querySelectorAll('[data-nav-target^="/"]')];
    expect(targets.length).toBeGreaterThan(0);

    for (const link of targets) {
      expect(link.className).toMatch(/\bwhitespace-nowrap\b/);
      expect(link.className).toMatch(/\boverflow-hidden\b/);
    }
  });

  it("keeps the label text mounted in the DOM whether the rail is expanded or collapsed", () => {
    const expanded = render(<AppSidebar isStaff={false} viewer={VIEWER} />);
    const expandedDesktop = within(expanded.container).getByTestId("app-sidebar-desktop");
    expect(within(expandedDesktop).getByText("บัญชี")).toBeInTheDocument();
    expanded.unmount();

    resetPathAndStorage("/watch/abc");
    const collapsed = render(<AppSidebar isStaff={false} viewer={VIEWER} />);
    const collapsedDesktop = within(collapsed.container).getByTestId("app-sidebar-desktop");
    // Still in the document — not removed via sr-only-as-unmount.
    expect(within(collapsedDesktop).getByText("บัญชี")).toBeInTheDocument();
  });

  it("expresses the collapsed label via opacity, not sr-only, and marks it decorative", () => {
    mockPathname = "/watch/abc";
    const { container } = render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = within(container).getByTestId("app-sidebar-desktop");
    const link = accountLink(desktop);
    const label = labelSpan(link);

    expect(label.className).toMatch(/\bopacity-0\b/);
    expect(label.className).not.toMatch(/\bsr-only\b/);
    expect(label.getAttribute("aria-hidden")).toBe("true");
  });

  it("does not hide the expanded label from assistive tech — it is the link's accessible name", () => {
    mockPathname = "/";
    const { container } = render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = within(container).getByTestId("app-sidebar-desktop");
    const link = accountLink(desktop);
    const label = labelSpan(link);

    expect(label.getAttribute("aria-hidden")).not.toBe("true");
  });
});

// ── 1b: the header block folds into the SAME choreography as the labels ──
//
// The wrap bug's root cause (see the 2b block above) also applied to the rail
// header's brand/role block, which used to hard-swap via `sr-only`. 1b
// replaces that with the identical kept-mounted fade+slide mechanism, plus
// structural nowrap+clip on the header block and both section kickers so
// none of them can ever wrap onto a second line mid-tween.

describe("AppSidebar — header block and kickers never wrap (1b)", () => {
  beforeEach(() => resetPathAndStorage());

  function headerBlock(desktop: HTMLElement) {
    const brand = within(desktop).getByText(BRAND_PLACEHOLDER);
    const block = brand.parentElement;
    if (!block) throw new Error("expected the brand text to have a wrapping header block");
    return block;
  }

  it("gives the header brand/role block whitespace-nowrap and overflow-hidden", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const block = headerBlock(desktop);

    expect(block.className).toMatch(/\bwhitespace-nowrap\b/);
    expect(block.className).toMatch(/\boverflow-hidden\b/);
  });

  it("truncates the brand line but not the role line", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const brand = within(desktop).getByText(BRAND_PLACEHOLDER);
    const role = within(desktop).getByText("นักเรียน");

    expect(brand.className).toMatch(/\btruncate\b/);
    expect(role.className).not.toMatch(/\btruncate\b/);
  });

  it("gives both section kickers whitespace-nowrap and overflow-hidden", () => {
    render(<AppSidebar isStaff viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const menuKicker = within(desktop).getByText("เมนู");
    const adminKicker = within(desktop).getByText("ผู้ดูแล");

    for (const kicker of [menuKicker, adminKicker]) {
      expect(kicker.className).toMatch(/\bwhitespace-nowrap\b/);
      expect(kicker.className).toMatch(/\boverflow-hidden\b/);
    }
  });
});

// ── 2a: "smoother" = parity + correct durations, not more motion ──
//
// Two guarantees: (1) every sidebar transition this direction owns lands on
// one of DESIGN.md's named buckets — 250ms for the rail's own width MOVE,
// 180ms for every REVEAL (labels, header block, cross-fades) — rather than
// the old undifferentiated `duration-200`; (2) the two remaining hard-swaps
// (the collapse-toggle icon, the kicker↔divider swap) now cross-fade via the
// same kept-mounted + opacity mechanism as the labels, instead of an instant
// unmount/mount.

describe("AppSidebar — durations land on DESIGN.md's named buckets (2a)", () => {
  beforeEach(() => resetPathAndStorage());

  it("moves the rail width on the 250ms medium bucket", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");

    // Not a trailing `\b` after `]`: neither side of a `]`→space boundary is
    // a word char, so `\bduration-\[250ms\]\b` can never match regardless of
    // the className (see the h-[100dvh] test above) — assert containment.
    expect(desktop.className).toContain("duration-[250ms]");
    expect(desktop.className).not.toMatch(/\bduration-200\b/);
  });

  it("reveals the nav labels and the header block on the 180ms short bucket", () => {
    mockPathname = "/watch/abc";
    const { container } = render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = within(container).getByTestId("app-sidebar-desktop");
    const brand = within(desktop).getByText(BRAND_PLACEHOLDER);
    const headerBlockEl = brand.parentElement;
    const accountLabel = [...desktop.querySelectorAll('[data-nav-target="/account"] span')].find(
      (s) => s.textContent === "บัญชี",
    );

    expect(headerBlockEl?.className ?? "").toContain("duration-[180ms]");
    expect(accountLabel?.className ?? "").toContain("duration-[180ms]");
    expect(headerBlockEl?.className).not.toMatch(/\bduration-200\b/);
    expect(accountLabel?.className).not.toMatch(/\bduration-200\b/);
  });
});

describe("AppSidebar — remaining hard-swaps now cross-fade (2a)", () => {
  beforeEach(() => resetPathAndStorage());

  it("keeps both collapse-toggle icons mounted and opacity-tweened, not hard-swapped", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const toggle = within(desktop).getByRole("button", { name: /ย่อแถบเมนู/ });

    // lucide icons render as <svg>; both the open and close glyphs must be
    // present in the DOM regardless of collapsed state, each carrying its
    // own opacity transition rather than one being conditionally rendered.
    const icons = [...toggle.querySelectorAll("svg")];
    expect(icons.length).toBe(2);
    for (const icon of icons) {
      expect(icon.getAttribute("class") ?? "").toMatch(/\btransition-opacity\b/);
      expect(icon.getAttribute("class") ?? "").toMatch(/\bopacity-(0|100)\b/);
    }
  });

  it("keeps both the kicker and the divider mounted under the staff section, cross-fading between them", () => {
    render(<AppSidebar isStaff viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const kicker = within(desktop).getByText("ผู้ดูแล");
    // The divider is the decorative hairline sibling sharing the kicker's
    // grid-overlap wrapper — both kept mounted, cross-fading via opacity.
    const wrapper = kicker.parentElement;
    if (!wrapper) throw new Error("expected the kicker to have a wrapping element");
    const divider = wrapper.querySelector('span[aria-hidden="true"]');

    expect(divider).not.toBeNull();
    expect(kicker.className).toMatch(/\btransition-opacity\b/);
    expect(divider?.className).toMatch(/\btransition-opacity\b/);
  });

  // The primary เมนู kicker was missed by the original 2a pass: it was still
  // conditionally MOUNTED (`{!railCollapsed ? renderKicker(...) : null}`), so
  // at the instant collapse starts the primary nav rows snap up by its height
  // instead of transitioning. Unlike ผู้ดูแล, it has no divider counterpart —
  // nothing cross-fades in to replace it — it stays mounted, reserving its
  // space, and simply fades out in place.
  it("keeps the primary เมนู kicker mounted (not unmounted) when the rail collapses, fading in place", () => {
    mockPathname = "/watch/abc";
    const { container } = render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = within(container).getByTestId("app-sidebar-desktop");
    const kicker = within(desktop).getByText("เมนู");

    expect(kicker.getAttribute("aria-hidden")).toBe("true");
    expect(kicker.className).toMatch(/\bopacity-0\b/);
    expect(kicker.className).toMatch(/\bpointer-events-none\b/);
    expect(kicker.className).toMatch(/\btransition-opacity\b/);
    expect(kicker.className).toContain("duration-[180ms]");
    expect(kicker.className).toMatch(/\bease-out\b/);
    expect(kicker.className).toMatch(/\bmotion-reduce:transition-none\b/);
  });

  it("shows the primary เมนู kicker fully, with no aria-hidden, when the rail is expanded", () => {
    mockPathname = "/";
    const { container } = render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = within(container).getByTestId("app-sidebar-desktop");
    const kicker = within(desktop).getByText("เมนู");

    expect(kicker.getAttribute("aria-hidden")).not.toBe("true");
    expect(kicker.className).toMatch(/\bopacity-100\b/);
  });

  it("keeps the primary เมนู kicker fully visible in the mobile drawer, which is always expanded", () => {
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const drawer = screen.getByTestId("mobile-disclosure");
    const kicker = within(drawer).getByText("เมนู");

    expect(kicker.getAttribute("aria-hidden")).not.toBe("true");
    expect(kicker.className).toMatch(/\bopacity-100\b/);
  });
});

// ── 3a/4a/5a: the footer strip shares the nav gutter, in both rail states,
// on one 8px lower-rail rhythm ──
//
// Rhythm contract, not a padding aesthetic: collapsed nav rows are `mx-auto
// w-11` boxes inside the nav's `px-2` gutter, so every glyph centers on the
// 64px spine's centerline. The footer strip used a flat `p-3` regardless of
// collapse state, leaving only 64-24=40px — never enough for a 44px box.
// Sharing the nav list's own `px-2` gutter (4a) is what lets the footer's
// trigger land on the exact same 44px box the nav rows use — expanded, not
// just collapsed, so the footer's CONTENT column lines up with the nav rows
// above it rather than sitting 4px further in.
//
// 5a folds the strip's TOP padding into the same rhythm: `pt-2` (8px) puts
// exactly `sideOffset={8}` of air between the full-bleed `border-t` divider
// and the trigger below it, so the popover opens into the same well it
// already floats above. `pb-3` (12px) is kept so the trigger doesn't jam the
// viewport floor — only the top pairs with the divider.

describe("AppSidebar — footer strip shares the nav gutter when collapsed (3a)", () => {
  beforeEach(() => resetPathAndStorage());

  function footerStrip(desktop: HTMLElement) {
    const root = desktop.querySelector('[data-slot="account-footer"]');
    if (!root) throw new Error("expected an account-footer root inside the desktop rail");
    const strip = root.parentElement;
    if (!strip) throw new Error("expected the account-footer root to have a parent (the footer strip)");
    return strip;
  }

  it("gives the collapsed footer strip the nav list's own px-2 gutter, not p-3", () => {
    mockPathname = "/watch/abc";
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const strip = footerStrip(desktop);

    expect(strip.className).toMatch(/\bpx-2\b/);
    expect(strip.className).not.toMatch(/\bp-3\b/);
  });

  it("puts the expanded footer strip on the nav's px-2 gutter with an 8px top well", () => {
    mockPathname = "/";
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const strip = footerStrip(desktop);

    // 4a: the expanded strip shares the nav's px-2 gutter — it no longer
    // gets a flat p-3 that would inset its content 4px past the nav rows.
    expect(strip.className).toMatch(/\bpx-2\b/);
    expect(strip.className).not.toMatch(/\bp-3\b/);
  });

  it("gives both rail states an 8px top well matching the popover's sideOffset (5a)", () => {
    mockPathname = "/";
    const expanded = render(<AppSidebar isStaff={false} viewer={VIEWER} />);
    const expandedStrip = footerStrip(screen.getByTestId("app-sidebar-desktop"));

    // pt-2 (8px) mirrors account-footer.tsx's `sideOffset={8}` — the trigger
    // sits exactly as far below the divider as the popover floats above it.
    expect(expandedStrip.className).toMatch(/\bpt-2\b/);
    // The full-bleed divider is unchanged: padding insets the strip's
    // CONTENT, not the border, which still spans the whole rail width.
    expect(expandedStrip.className).toMatch(/\bborder-t\b/);
    expect(expandedStrip.className).toMatch(/\bborder-border\b/);
    expanded.unmount();

    resetPathAndStorage("/watch/abc");
    render(<AppSidebar isStaff={false} viewer={VIEWER} />);
    const collapsedStrip = footerStrip(screen.getByTestId("app-sidebar-desktop"));

    expect(collapsedStrip.className).toMatch(/\bpt-2\b/);
  });
});

// ── 3b: the active mark grows in, it does not just appear ──
//
// The mark is conditionally MOUNTED (`{active ? <span/> : null}`), so a
// simple mount gives it no "before" frame to tween from. Tailwind's
// `starting:` variant (compiles to `@starting-style`) supplies one: the mark
// starts at `scale-y-0` and grows to its resting `scale-y-100` the instant it
// mounts, on the 180ms short bucket with enter easing (`ease-out`),
// `origin-center` so the growth stays anchored at the mark's own centre
// rather than sliding down from a fixed top. This coexists with the row's
// existing `-translate-y-1/2` vertical-centring because Tailwind v4 composes
// `translate` and `scale` as independent CSS properties (not folded into one
// `transform`), and `transition-transform` covers both (its
// `transition-property` is `transform, translate, scale, rotate`).

describe("AppSidebar — the active mark grows in (3b)", () => {
  beforeEach(() => resetPathAndStorage());

  it("grows the active mark in on a centred scaleY, on the 180ms short bucket, honoring reduced motion", () => {
    mockPathname = "/courses";
    render(<AppSidebar isStaff viewer={VIEWER} />);

    const desktop = screen.getByTestId("app-sidebar-desktop");
    const mark = within(desktop).getByTestId("nav-active-mark");

    expect(mark.className).toMatch(/\borigin-center\b/);
    expect(mark.className).toMatch(/\bscale-y-100\b/);
    expect(mark.className).toMatch(/\bstarting:scale-y-0\b/);
    expect(mark.className).toMatch(/\btransition-transform\b/);
    // Not `\bduration-\[180ms\]\b`: a trailing `\b` can't anchor after a
    // closing `]` (neither side of the `]`→space boundary is a word char —
    // see the h-[100dvh] test above) — assert containment instead.
    expect(mark.className).toContain("duration-[180ms]");
    expect(mark.className).toMatch(/\bease-out\b/);
    expect(mark.className).toMatch(/\bmotion-reduce:transition-none\b/);
  });
});
