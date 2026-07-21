// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

// WatchBudget variant board — three genuinely different framings of "time
// remaining" for a capped enrollment (Phase 5). This is CONTRACT coverage
// across all three candidates, not per-variant pixels: only one of these
// survives the pick, so per-variant snapshot-style assertions would just be
// thrown away. Every assertion here encodes one of the two domain rules a
// variant must not break (see watch-budget-variants.tsx's header comment):
//   1. never render `bg-primary` (the content-progress fill)
//   2. the drained/reached state is an expected limit, not an error — it must
//      still render its numbers (never hide), and it must carry a real
//      accessible meter contract (role=progressbar + a matching aria-valuenow
//      + an accessible name), same as every other state.
//
// Budget fixtures are built the same way _derive.test.ts builds its tone-
// bucket fixtures: real `deriveCourseHomeView` over the shared `courseHomePrimary`
// fixture, with `watchSecondsUsed`/`watchCapSeconds` overridden — never
// hand-rolled view-model objects.
import { courseHomePrimary } from "../_fixtures";
import { deriveCourseHomeView } from "../_derive";
import type { WatchBudgetView } from "../_derive";
import { watchBudgetVariants } from "./watch-budget-variants";

const NOW = new Date("2026-07-15T12:00:00+07:00");

function budgetAt(watchSecondsUsed: number, watchCapSeconds: number): WatchBudgetView {
  const { budget } = deriveCourseHomeView(
    { ...courseHomePrimary, watchSecondsUsed, watchCapSeconds },
    NOW,
  );
  return budget!;
}

// The four states the real board (and CI) can throw at any variant.
const STATES: { label: string; budget: WatchBudgetView }[] = [
  { label: "plenty left (green)", budget: budgetAt(7200 * 0.2, 7200) },
  { label: "getting low (amber)", budget: budgetAt(7200 * 0.75, 7200) },
  { label: "fully drained (red)", budget: budgetAt(7200, 7200) },
  { label: "nothing used yet", budget: budgetAt(0, 7200) },
];

const DRAINED = STATES[2].budget;
const UNUSED = STATES[3].budget;

describe("watchBudgetVariants — exports exactly three real directions", () => {
  it("has ids v1, v2, v3", () => {
    expect(watchBudgetVariants.map((v) => v.id)).toEqual(["v1", "v2", "v3"]);
  });

  it("gives each variant a non-empty Thai name and blurb", () => {
    for (const variant of watchBudgetVariants) {
      expect(variant.name.length).toBeGreaterThan(0);
      expect(variant.blurb.length).toBeGreaterThan(0);
    }
  });

  it("the three blurbs are genuinely distinct (not restatements of one idea)", () => {
    const blurbs = new Set(watchBudgetVariants.map((v) => v.blurb));
    expect(blurbs.size).toBe(watchBudgetVariants.length);
  });
});

describe.each(watchBudgetVariants)("$id — $name", ({ Component }) => {
  it.each(STATES)("renders both the remaining and cap labels for $label", ({ budget }) => {
    const { container } = render(<Component budget={budget} />);

    expect(container.textContent).toContain(budget.remainingLabel);
    expect(container.textContent).toContain(budget.capLabel);
  });

  it("renders the fully-drained state's 0 นาที remaining rather than hiding it", () => {
    const { container } = render(<Component budget={DRAINED} />);

    expect(DRAINED.remainingLabel).toBe("0 นาที");
    expect(DRAINED.usedPercent).toBe(100);
    expect(container.textContent).toContain("0 นาที");
  });

  it("renders the never-used state (0 นาที used, 0%) rather than hiding it", () => {
    const { container } = render(<Component budget={UNUSED} />);

    expect(UNUSED.usedLabel).toBe("0 นาที");
    expect(UNUSED.usedPercent).toBe(0);
    expect(container.textContent.trim().length).toBeGreaterThan(0);
    expect(container.textContent).toContain("0 นาที");
  });

  it("never renders bg-primary — that fill is reserved for content progress (rule 1)", () => {
    const { container } = render(<Component budget={DRAINED} />);

    // Word-boundary + negative lookahead so this doesn't false-positive on
    // bg-primary-hover / bg-primary-foreground, which are fine.
    expect(container.innerHTML).not.toMatch(/\bbg-primary\b(?!-)/);
  });

  it.each(STATES)(
    "carries a real progressbar meter whose aria-valuenow matches usedPercent, for $label",
    ({ budget }) => {
      render(<Component budget={budget} />);

      const meter = screen.getByRole("progressbar");
      expect(meter).toHaveAttribute("aria-valuenow", String(budget.usedPercent));
      expect(meter).toHaveAttribute("aria-valuemin", "0");
      expect(meter).toHaveAttribute("aria-valuemax", "100");
      expect(meter).toHaveAccessibleName();
    },
  );
});
