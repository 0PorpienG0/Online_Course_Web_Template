// @vitest-environment jsdom
//
// Batch 3 / F13 (Q4) — WatchBudgetChip component tests.
//
// Locked distinctions under test:
//   - Purely a thin presentational wrapper around watchWarningText: renders
//     nothing when that returns null (uncapped, zero-remaining, or above the
//     quiet threshold), otherwise renders its exact text.
//   - Must sit strictly BELOW the watermark layer (z-10) in stacking order —
//     z-5 — and must never intercept clicks (pointer-events-none), since it
//     floats over the video/controls.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { WatchBudgetChip } from "./watch-budget-chip";

afterEach(cleanup);

describe("WatchBudgetChip — hidden cases", () => {
  it("renders nothing when remaining is null (uncapped)", () => {
    render(<WatchBudgetChip remaining={null} />);
    expect(screen.queryByTestId("watch-budget-chip")).not.toBeInTheDocument();
  });

  it("renders nothing when remaining is well above the quiet threshold", () => {
    render(<WatchBudgetChip remaining={5000} />);
    expect(screen.queryByTestId("watch-budget-chip")).not.toBeInTheDocument();
  });
});

describe("WatchBudgetChip — visible cases", () => {
  it("shows the minutes-remaining text at 480s (~8 min)", () => {
    render(<WatchBudgetChip remaining={480} />);
    const node = screen.getByTestId("watch-budget-chip");
    expect(node).toBeInTheDocument();
    expect(node).toHaveTextContent("~8 min of watch time left");
  });

  it("shows the under-a-minute text at 30s", () => {
    render(<WatchBudgetChip remaining={30} />);
    const node = screen.getByTestId("watch-budget-chip");
    expect(node).toBeInTheDocument();
    expect(node).toHaveTextContent("less than a minute of watch time left");
  });
});

describe("WatchBudgetChip — stacking / interaction contract", () => {
  it("carries z-5 (never occludes the z-10 watermark) and is pointer-events-none", () => {
    render(<WatchBudgetChip remaining={480} />);
    const node = screen.getByTestId("watch-budget-chip");
    const hasZ5Class = node.className.includes("z-[5]") || node.className.includes("z-5");
    const hasZ5Style = node.style.zIndex === "5";
    expect(hasZ5Class || hasZ5Style).toBe(true);
    expect(node.className.includes("pointer-events-none")).toBe(true);
  });
});
