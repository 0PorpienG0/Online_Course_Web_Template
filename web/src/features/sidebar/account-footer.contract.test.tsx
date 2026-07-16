// @vitest-environment jsdom
//
// CONTRACT tests for the sidebar's account affordance.
//
// These assert what must remain true through ANY redesign of this component
// (Q4's contract/design-lock split). They deliberately say nothing about how
// the affordance looks or what interaction model it uses — a menu, an inline
// row, a disclosure, a link out to /account are all free choices. What is not
// free: it renders the viewer the SERVER already identified, it never fetches
// the session on the client, and it can sign out.
//
// TABLE-DRIVEN over the two surfaces the component renders on (see the table
// below for why that is the axis, and what it replaced). What does not differ,
// and is asserted identically for both: the viewer comes from props, the name
// and email are surfaced, signing out calls signOut() then router.refresh(),
// and there is no signed-out branch and no loading skeleton.
//
// The data contract this locks (Q5): `(app)/layout.tsx` already awaits
// requireSession() and holds `user`, yet passed only `isStaff` — so this
// component re-fetched the same user via client useSession, flashed an
// isPending skeleton for a user the server had already resolved, and carried
// an unreachable `!session -> "Sign in"` branch inside a requireSession-gated
// route group. (Its stated rationale named deleted product: "so the
// prerendered-static landing pages stay static" — marketing was killed and /
// is the dashboard.)
//
// How the no-client-fetch rule is enforced: the auth client mock below
// deliberately does NOT export useSession. If any of these components ever
// reaches for it, these renders throw rather than quietly passing.

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  type RenderResult,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockRouterRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRouterRefresh }),
}));

const mockSignOut = vi.fn();

vi.mock("@/features/auth/client", () => ({
  // No useSession export, on purpose — see the header note.
  signOut: () => mockSignOut(),
}));

import { AccountFooter } from "./account-footer";
import type { FooterSurface } from "./shell";
import type { SidebarViewer } from "./viewer";

const VIEWER: SidebarViewer = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  role: "student",
};

// This table used to run over four candidate DESIGNS, while the redesign was
// still choosing between them. The pick is made — the winner is the floating
// account card, it now IS this component, and the variants are deleted.
//
// So the table now runs over the axis that genuinely still varies: the two
// SURFACES the winner renders on. `surface="rail"` is the desktop popover card;
// `surface="drawer"` is the mobile bottom sheet. They are one component's two
// presentations, not two components, and the contract below is indifferent to
// which one you are looking at — that indifference is exactly the point. Every
// assertion here survived a Base UI Menu becoming a card-and-sheet without
// moving, which is the evidence that it was contract and not design.
const SURFACES: [string, FooterSurface][] = [
  ["rail — the desktop popover card", "rail"],
  ["drawer — the mobile bottom sheet", "drawer"],
];

const clickButton = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  mockSignOut.mockClear();
  mockRouterRefresh.mockClear();
});

afterEach(() => {
  cleanup();
});

describe.each(SURFACES)("account affordance — contract: %s", (_name, surface) => {
  // The gestures are identical across both surfaces, which was not a given: the
  // reveal is a trigger named เมนูบัญชี and the exit is one press of ออกจากระบบ,
  // whether that lands in a portalled card or a sheet. Decision 5a is why the
  // exit is one press on both and never an arm-then-confirm.
  const controlName = /เมนูบัญชี/;
  const reveal = () => clickButton(/เมนูบัญชี/);
  const exit = () => {
    clickButton(/เมนูบัญชี/);
    clickButton(/ออกจากระบบ/);
  };
  const renderIt = (): RenderResult => render(<AccountFooter viewer={VIEWER} surface={surface} />);

  it("renders from server-resolved props without any client session fetch", () => {
    // The mock has no useSession; reaching this assertion at all proves the
    // component read the viewer off its props.
    renderIt();

    expect(screen.getByRole("button", { name: controlName })).toBeInTheDocument();
  });

  it("surfaces the viewer's name and email the server already identified", () => {
    renderIt();

    reveal();

    // getAllBy, not getBy: the contract is that the viewer IS surfaced, not
    // that it is surfaced exactly once. Direction C legitimately prints the
    // name twice — once on the rail trigger, once on the card it opens — and
    // "exactly one node" would be a design rule smuggled into the contract.
    expect(screen.getAllByText("Ada Lovelace").length).toBeGreaterThan(0);
    expect(screen.getAllByText("ada@example.com").length).toBeGreaterThan(0);
  });

  it("signs out and refreshes so the server guards re-run", async () => {
    renderIt();

    exit();

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockRouterRefresh).toHaveBeenCalledTimes(1));
  });

  it("renders no signed-out branch — this component only mounts inside a gated group", () => {
    renderIt();
    reveal();

    expect(screen.queryByRole("link", { name: /sign in|เข้าสู่ระบบ/i })).not.toBeInTheDocument();
  });

  it("renders no loading skeleton — the server resolved the viewer before this rendered", () => {
    const { container } = renderIt();
    reveal();

    expect(container.querySelector('[aria-hidden][class*="animate-pulse"]')).toBeNull();
    // The old isPending placeholder: a bare muted circle standing in for the
    // avatar. Nothing may render a stand-in for data we already have.
    expect(container.querySelector("div.bg-muted.rounded-full")).toBeNull();
  });
});
