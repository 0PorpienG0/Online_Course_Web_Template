// @vitest-environment jsdom
//
// Batch 3 / F13 (Q2) — WatchBudgetSummary component tests.
//
// Locked distinctions under test:
//   - Renders NOTHING when uncapped (watchCapSeconds === null).
//   - When capped, shows a budget meter (used vs. remaining watch TIME), never
//     content-progress and never a percentage of course length.
//   - Handles the fully-used edge case (remaining === 0) without leaking a
//     literal "null" into the DOM — formatTotalDuration(0) returns null, so
//     the component must fall back to an explicit "0m"-style string.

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

  it("shows the remaining budget (7200 - 3000 = 4200s -> \"1h 10m\")", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={3000} watchCapSeconds={7200} />,
    );
    expect(screen.getByTestId("watch-budget-summary")).toHaveTextContent(
      "1h 10m",
    );
  });

  it("shows the used figure (3000s -> \"50m\")", () => {
    render(
      <WatchBudgetSummary watchSecondsUsed={3000} watchCapSeconds={7200} />,
    );
    expect(screen.getByTestId("watch-budget-summary")).toHaveTextContent(
      "50m",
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
    expect(node).toHaveTextContent("0m");
    expect(node.textContent).not.toMatch(/null/i);
  });

  it("clamps the displayed 'used' to the cap when a beat over-credits past it", () => {
    // used (7800s = 2h 10m) exceeds cap (7200s = 2h). The line must never read
    // higher than the allotment, so 'used' displays as the cap, not the overage.
    render(
      <WatchBudgetSummary watchSecondsUsed={7800} watchCapSeconds={7200} />,
    );
    const node = screen.getByTestId("watch-budget-summary");
    expect(node).toHaveTextContent("2h used of 2h");
    expect(node).toHaveTextContent("0m left");
    expect(node.textContent).not.toMatch(/2h 10m/);
  });
});
