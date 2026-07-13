import { describe, it, expect } from "vitest";
import { remainingSeconds, watchWarningText } from "./watch-budget";

// TC7 — watch-time budget warning, pure core. Two pure functions:
//   remainingSeconds  — cap/used arithmetic, clamped at 0, null cap -> null.
//   watchWarningText  — quiet chip copy, threshold INCLUSIVE, ceil-rounded
//                        minutes, "less than a minute" under 60s.
// Mirrors heartbeat-core.test.ts style: one describe per function, named
// branches, fixed fixtures.

describe("remainingSeconds", () => {
  it("uncapped: null cap -> null", () => {
    expect(remainingSeconds(0, null)).toBeNull();
  });

  it("cap 600, used 0 -> 600", () => {
    expect(remainingSeconds(0, 600)).toBe(600);
  });

  it("cap 600, used 590 -> 10", () => {
    expect(remainingSeconds(590, 600)).toBe(10);
  });

  it("used exceeds cap: cap 600, used 700 -> clamped to 0 (never negative)", () => {
    expect(remainingSeconds(700, 600)).toBe(0);
  });

  it("cap 600, used 600 -> 0 (exactly exhausted)", () => {
    expect(remainingSeconds(600, 600)).toBe(0);
  });
});

describe("watchWarningText", () => {
  // ── hidden cases ───────────────────────────────────────────────────────

  it("remaining null (uncapped) -> hidden", () => {
    expect(watchWarningText(null)).toBeNull();
  });

  it("remaining 0 -> hidden (capped terminal overlay owns zero)", () => {
    expect(watchWarningText(0)).toBeNull();
  });

  it("remaining negative (defensive, -5) -> hidden", () => {
    expect(watchWarningText(-5)).toBeNull();
  });

  it("remaining 601 (just above default threshold) -> hidden", () => {
    expect(watchWarningText(601)).toBeNull();
  });

  // ── inclusive threshold boundary + minute rounding ────────────────────

  it("remaining exactly 600 (threshold INCLUSIVE) -> ~10 min", () => {
    expect(watchWarningText(600)).toBe("~10 min of watch time left");
  });

  it("remaining 480 -> ~8 min", () => {
    expect(watchWarningText(480)).toBe("~8 min of watch time left");
  });

  it("remaining 61 -> ~2 min (ceil rounds up)", () => {
    expect(watchWarningText(61)).toBe("~2 min of watch time left");
  });

  it("remaining 60 -> ~1 min (60 is NOT < 60)", () => {
    expect(watchWarningText(60)).toBe("~1 min of watch time left");
  });

  it("remaining 59 -> less than a minute", () => {
    expect(watchWarningText(59)).toBe("less than a minute of watch time left");
  });

  it("remaining 1 -> less than a minute", () => {
    expect(watchWarningText(1)).toBe("less than a minute of watch time left");
  });

  // ── custom threshold param ─────────────────────────────────────────────

  it("custom threshold 120: remaining 121 -> hidden", () => {
    expect(watchWarningText(121, 120)).toBeNull();
  });

  it("custom threshold 120: remaining 120 -> ~2 min", () => {
    expect(watchWarningText(120, 120)).toBe("~2 min of watch time left");
  });
});
