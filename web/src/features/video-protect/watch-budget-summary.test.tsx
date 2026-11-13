// @vitest-environment jsdom
//
// Batch 3 / F13 (Q2) — WatchBudgetSummary component tests.
// Fix 3a — extended for the visual drain-meter (green -> amber -> red).
//
// Locked distinctions under test:
//   - Renders NOTHING when uncapped (watchCapSeconds === null).
//   - When capped, shows a budget meter (used vs. remaining watch TIME), never
//     content-progress and never a percentage of course length.
//   - Handles the fully-used edge case (remaining === 0) without leaking a
//     literal "null" into the DOM — formatTotalDuration(0) returns null, so
//     the component must fall back to an explicit "0 นาที"-style string.
//   - The meter fill width reflects the used-fraction and its bucket drains
//     green -> amber -> red at the documented thresholds (0.7, 0.9), matching
//     `watchBudgetMeterColor` in ./watch-budget. The bucket NAMES stay
//     green/amber/red (internal semantic), but the rendered CSS tokens are
//     `bg-success` for green and `bg-warning` for BOTH amber and red — budget
//     "reached" is an expected limit, not a failure (DESIGN "Security Tone"),
//     so it must never render as error-red. Low vs. reached stay
//     distinguishable by the bar's fill value, not by alarm color.
//   - The used/remaining NUMBERS are still shown as text alongside the meter.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { WatchBudgetSummary } from "./watch-budget-summary";

afterEach(cleanup);

describe("WatchBudgetSummary — uncapped", () => {
  it("renders nothing when watchCapSeconds is null", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={1200} watchCapSeconds={null} />,
    );
    expect(screen.queryByTestId("watch-budget-summary")).not.toBeInTheDocument();
  });
});

describe("WatchBudgetSummary — capped, budget remaining", () => {
  it("renders the budget block", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={3000} watchCapSeconds={7200} />,
    );
    expect(screen.getByTestId("watch-budget-summary")).toBeInTheDocument();
  });

  it("labels the block as watch time / budget, not progress", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={3000} watchCapSeconds={7200} />,
    );
    expect(screen.getByTestId("watch-budget-summary")).toHaveTextContent(
      /watch time/i,
    );
  });

  it("shows the remaining budget (7200 - 3000 = 4200s -> \"1 ชม. 10 นาที\")", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={3000} watchCapSeconds={7200} />,
    );
    expect(screen.getByTestId("watch-budget-summary")).toHaveTextContent(
      "1 ชม. 10 นาที",
    );
  });

  it("shows the used figure (3000s -> \"50m\")", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={3000} watchCapSeconds={7200} />,
    );
    expect(screen.getByTestId("watch-budget-summary")).toHaveTextContent(
      "50 นาที",
    );
  });
});

describe("WatchBudgetSummary — fully used", () => {
  it("renders the block with 0 remaining, without leaking a literal 'null'", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={7200} watchCapSeconds={7200} />,
    );
    const node = screen.getByTestId("watch-budget-summary");
    expect(node).toBeInTheDocument();
    expect(node).toHaveTextContent("0 นาที");
    expect(node.textContent).not.toMatch(/null/i);
  });

  it("clamps the displayed 'used' to the cap when a beat over-credits past it", () => {
    // used (7800s = 2 ชม. 10 นาที) exceeds cap (7200s = 2 ชม.). The line must
    // never read higher than the allotment, so 'used' displays as the cap, not
    // the overage.
    render(
      <WatchBudgetSummary watchSecondsUsed={7800} watchCapSeconds={7200} />,
    );
    const node = screen.getByTestId("watch-budget-summary");
    expect(node).toHaveTextContent("2 ชม. used of 2 ชม.");
    expect(node).toHaveTextContent("0 นาที left");
    expect(node.textContent).not.toMatch(/2 ชม. 10 นาที/);
  });
});

describe("WatchBudgetSummary — visual drain meter (Fix 3a)", () => {
  it("renders a meter fill element when capped", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={100} watchCapSeconds={1000} />,
    );
    expect(screen.getByTestId("watch-budget-meter-fill")).toBeInTheDocument();
  });

  it("fill width reflects the used-fraction (100 / 1000 -> 10%)", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={100} watchCapSeconds={1000} />,
    );
    expect(screen.getByTestId("watch-budget-meter-fill")).toHaveStyle({
      width: "10%",
    });
  });

  it("colors the fill success-green below the green/amber boundary (10% used)", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={100} watchCapSeconds={1000} />,
    );
    expect(screen.getByTestId("watch-budget-meter-fill").className).toMatch(
      /bg-success/,
    );
  });

  it("colors the fill warning exactly at the green/amber boundary (70% used)", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={700} watchCapSeconds={1000} />,
    );
    const fill = screen.getByTestId("watch-budget-meter-fill");
    expect(fill).toHaveStyle({ width: "70%" });
    expect(fill.className).toMatch(/bg-warning/);
  });

  // "Reached" is an EXPECTED LIMIT, not a failure (DESIGN "Security Tone") —
  // it must NOT render as error-red. It shares `bg-warning` with the "low"
  // bucket; low vs. reached stay distinguishable by the bar's fill value
  // (90% vs 100%), not by alarm color.
  it("colors the fill warning (not error-red) exactly at the amber/red boundary (90% used)", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={900} watchCapSeconds={1000} />,
    );
    const fill = screen.getByTestId("watch-budget-meter-fill");
    expect(fill).toHaveStyle({ width: "90%" });
    expect(fill.className).toMatch(/bg-warning/);
    expect(fill.className).not.toMatch(/bg-red|bg-error/);
  });

  it("colors the fill warning (not error-red) when fully used (100%)", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={1000} watchCapSeconds={1000} />,
    );
    const fill = screen.getByTestId("watch-budget-meter-fill");
    expect(fill).toHaveStyle({ width: "100%" });
    expect(fill.className).toMatch(/bg-warning/);
    expect(fill.className).not.toMatch(/bg-red|bg-error/);
  });

  it("clamps the fill width to 100% when a beat over-credits past the cap", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={1200} watchCapSeconds={1000} />,
    );
    const fill = screen.getByTestId("watch-budget-meter-fill");
    expect(fill).toHaveStyle({ width: "100%" });
    expect(fill.className).toMatch(/bg-warning/);
  });

  it("exposes progressbar semantics for accessibility", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={700} watchCapSeconds={1000} />,
    );
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "70");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar.getAttribute("aria-label")).toMatch(/watch time/i);
  });

  it("still shows the used/remaining numbers alongside the meter, not just the bar", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={3000} watchCapSeconds={7200} />,
    );
    const node = screen.getByTestId("watch-budget-summary");
    expect(node).toHaveTextContent("50 นาที");
    expect(node).toHaveTextContent("1 ชม. 10 นาที");
  });

  it("keeps the label 'Watch time' distinct from content-progress wording", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={3000} watchCapSeconds={7200} />,
    );
    const node = screen.getByTestId("watch-budget-summary");
    expect(node).toHaveTextContent(/watch time/i);
    expect(node.textContent).not.toMatch(/lessons/i);
  });
});
