import { describe, it, expect } from "vitest";
import { watchBudgetMeterColor } from "./watch-budget";

// Fix 3a — pure color-bucket helper for the course-home watch-budget DRAIN
// meter. Thresholds (documented alongside the implementation):
//   usedFraction < 0.7  -> green
//   usedFraction < 0.9  -> amber
//   usedFraction >= 0.9 -> red
// Boundaries are exclusive on the lower bucket: exactly 0.7 is "amber",
// exactly 0.9 is "red".

describe("watchBudgetMeterColor", () => {
  it("0 -> green (no budget used)", () => {
    expect(watchBudgetMeterColor(0)).toBe("green");
  });

  it("0.5 -> green (mid-low usage)", () => {
    expect(watchBudgetMeterColor(0.5)).toBe("green");
  });

  it("just under the green/amber boundary (0.69) -> green", () => {
    expect(watchBudgetMeterColor(0.69)).toBe("green");
  });

  it("exactly at the green/amber boundary (0.7) -> amber", () => {
    expect(watchBudgetMeterColor(0.7)).toBe("amber");
  });

  it("0.8 -> amber (mid usage)", () => {
    expect(watchBudgetMeterColor(0.8)).toBe("amber");
  });

  it("just under the amber/red boundary (0.89) -> amber", () => {
    expect(watchBudgetMeterColor(0.89)).toBe("amber");
  });

  it("exactly at the amber/red boundary (0.9) -> red", () => {
    expect(watchBudgetMeterColor(0.9)).toBe("red");
  });

  it("0.95 -> red (near-exhausted)", () => {
    expect(watchBudgetMeterColor(0.95)).toBe("red");
  });

  it("1 -> red (fully exhausted)", () => {
    expect(watchBudgetMeterColor(1)).toBe("red");
  });

  it("clamps below 0 (defensive, -0.5) -> green", () => {
    expect(watchBudgetMeterColor(-0.5)).toBe("green");
  });

  it("clamps above 1 (over-credited beat, 1.2) -> red", () => {
    expect(watchBudgetMeterColor(1.2)).toBe("red");
  });
});
