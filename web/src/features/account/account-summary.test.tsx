// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";

// AccountSummary — the locked composite, promoted from the kit/account
// variant board's v1 ("identity leads"). The board's three throwaway
// candidates are gone; these are the contract tests that survive the pick,
// carried over from account-summary-variants.test.tsx and re-pointed at the
// one real component, plus the assertions the board could not make (the
// pinned date locale, the identity-leads bet itself).
//
// Fixtures are the shared set in ./account-fixtures (they outlived the board
// that introduced them): three lease states plus the empty-name degrade case.
// Dates there are fixed and `now` is injected, so nothing here can go green or
// red with the wall clock.
import { deriveAccountView } from "./account-core";
import {
  accountFixtureNow,
  accountLeaseActive,
  accountLeaseIdle,
  accountNoLease,
} from "./account-fixtures";
import { AccountSummary } from "./account-summary";

afterEach(() => {
  cleanup();
});

const activeView = deriveAccountView(accountLeaseActive, accountFixtureNow);
const idleView = deriveAccountView(accountLeaseIdle, accountFixtureNow);
const noLeaseView = deriveAccountView(accountNoLease, accountFixtureNow);

const ALL_VIEWS = [
  { label: "lease-active", view: activeView },
  { label: "lease-idle", view: idleView },
  { label: "no-lease", view: noLeaseView },
] as const;

const NAMED_VIEWS = [
  { label: "lease-active", view: activeView },
  { label: "lease-idle", view: idleView },
] as const;

// The exact Thai strings the component renders per lease status — matched
// here (not re-derived) so the distinguishability assertions are precise
// rather than "the text differs somehow."
const LEASE_TEXT = {
  active: "ใช้งานอยู่ในขณะนี้",
  idle: "ไม่มีการใช้งานในขณะนี้",
  none: "ยังไม่มีการเข้าใช้งาน",
} as const;

const NUMBERED_PALETTE_REGEX =
  /\b(?:bg|text|border|ring|outline|fill|stroke|from|to|via|divide|placeholder|accent|caret|decoration|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950)(?:\/\d+(?:\.\d+)?)?\b/;

describe("AccountSummary", () => {
  it.each(ALL_VIEWS)("renders email and roleLabel for every fixture ($label)", ({ view }) => {
    const { container } = render(<AccountSummary view={view} />);
    const text = container.textContent ?? "";
    expect(text).toContain(view.email);
    expect(text).toContain(view.roleLabel);
  });

  it.each(NAMED_VIEWS)("renders the name when it is non-empty ($label)", ({ view }) => {
    const { container } = render(<AccountSummary view={view} />);
    expect(container.textContent ?? "").toContain(view.name);
  });

  it("the empty-name fixture still identifies the account via email and doesn't crash", () => {
    expect(noLeaseView.name).toBe("");
    expect(() => render(<AccountSummary view={noLeaseView} />)).not.toThrow();

    const { container } = render(<AccountSummary view={noLeaseView} />);
    const text = container.textContent ?? "";
    expect(text).toContain(noLeaseView.email);
    expect(text.trim().length).toBeGreaterThan(0);
  });

  it("renders each lease status as distinguishable text, and ACTIVE differs from IDLE", () => {
    const { container: activeContainer } = render(<AccountSummary view={activeView} />);
    expect(activeContainer.textContent).toContain(LEASE_TEXT.active);
    cleanup();

    const { container: idleContainer } = render(<AccountSummary view={idleView} />);
    expect(idleContainer.textContent).toContain(LEASE_TEXT.idle);
    cleanup();

    const { container: noneContainer } = render(<AccountSummary view={noLeaseView} />);
    expect(noneContainer.textContent).toContain(LEASE_TEXT.none);

    expect(LEASE_TEXT.active).not.toBe(LEASE_TEXT.idle);
  });

  // ── The locked bet: identity leads ──────────────────────────────────────
  //
  // This is the whole point of the pick, so it gets a test rather than only a
  // comment. If someone later demotes the name out of the heading slot, or
  // promotes the lease to a headline, that is a re-decision of a human's
  // board pick and it should break here first.

  it("leads with identity: the name is the heading, at heading scale", () => {
    render(<AccountSummary view={activeView} />);
    const heading = document.querySelector("h2");

    expect(heading).not.toBeNull();
    expect(heading?.textContent).toBe(activeView.name);
    expect(heading?.className).toContain("text-2xl");
  });

  it("falls back to the email in the heading slot when the name is empty", () => {
    render(<AccountSummary view={noLeaseView} />);
    expect(document.querySelector("h2")?.textContent).toBe(noLeaseView.email);
  });

  it("does not promote the lease to a heading — it stays a chip in the meta row", () => {
    render(<AccountSummary view={activeView} />);

    for (const heading of document.querySelectorAll("h1, h2, h3")) {
      expect(heading.textContent).not.toContain(LEASE_TEXT.active);
    }
    // The status still renders — as a badge, not a headline.
    const badge = document.querySelector('[data-slot="badge"]');
    expect(badge?.textContent).toBe(LEASE_TEXT.active);
  });

  // ── Regression guards ───────────────────────────────────────────────────

  it("pins the date locale so a host's default locale can't change the format", () => {
    const { container } = render(<AccountSummary view={activeView} />);
    const memberSince = activeView.memberSince;

    // Compared against both renderings of the SAME instant rather than a
    // literal "02/09/2025": the fixture's createdAt is 08:30+07:00 (= 01:30
    // UTC), so a runner in a western timezone legitimately renders the
    // previous day, and a hardcoded date would flake on CI while telling us
    // nothing about the locale. What must hold in every timezone is that the
    // page renders en-GB's day/month/year and NOT the en-US month/day/year a
    // default-locale host would produce.
    expect(container.textContent).toContain(memberSince.toLocaleDateString("en-GB"));
    expect(container.textContent).not.toContain(memberSince.toLocaleDateString("en-US"));
  });

  it("never emits a numbered Tailwind palette class in any fixture's markup", () => {
    for (const { view } of ALL_VIEWS) {
      const { container } = render(<AccountSummary view={view} />);
      expect(container.innerHTML).not.toMatch(NUMBERED_PALETTE_REGEX);
      cleanup();
    }
  });

  it("never uses font-mono on any rendered number or date", () => {
    for (const { view } of ALL_VIEWS) {
      const { container } = render(<AccountSummary view={view} />);
      expect(container.innerHTML).not.toMatch(/font-mono/);
      cleanup();
    }
  });

  it("never uses leading-none or leading-tight anywhere (Thai vowel/tone-mark clipping)", () => {
    for (const { view } of ALL_VIEWS) {
      const { container } = render(<AccountSummary view={view} />);
      expect(container.innerHTML).not.toMatch(/leading-none|leading-tight/);
      cleanup();
    }
  });

  it("never renders device-implying copy", () => {
    for (const { view } of ALL_VIEWS) {
      const { container } = render(<AccountSummary view={view} />);
      expect(container.textContent ?? "").not.toMatch(/อุปกรณ์|device/i);
      cleanup();
    }
  });
});
