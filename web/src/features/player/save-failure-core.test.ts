import { describe, it, expect } from "vitest";
import {
  SAVE_FAILURE_CHIP_THRESHOLD,
  nextFailureCount,
  chipVisible,
} from "./save-failure-core";

// F21 — sustained save-failure chip, pure core.
//
// A silent save-position write can fail forever with zero user feedback.
// nextFailureCount tracks CONSECUTIVE true write-errors (not skip verdicts —
// those are expected/authorized no-ops, not failures) during active
// playback; chipVisible flips on once the count reaches the threshold.
//
// Acceptance criteria:
//   AC1: "error" outcomes accumulate the counter by 1 each time.
//   AC2: "ok" resets the counter to 0 regardless of prior value.
//   AC3: "skipped" leaves the counter unchanged (not a failure, not a success).
//   AC4: chipVisible is false below the threshold, true at and above it.

describe("SAVE_FAILURE_CHIP_THRESHOLD", () => {
  it("is 3", () => {
    expect(SAVE_FAILURE_CHIP_THRESHOLD).toBe(3);
  });
});

describe("nextFailureCount", () => {
  // ── error accumulates ──────────────────────────────────────────────────

  it("AC1 — 'error' from 0 → 1", () => {
    expect(nextFailureCount(0, "error")).toBe(1);
  });

  it("AC1 — 'error' accumulates across repeated calls (0→1→2→3)", () => {
    let count = 0;
    count = nextFailureCount(count, "error");
    count = nextFailureCount(count, "error");
    count = nextFailureCount(count, "error");
    expect(count).toBe(3);
  });

  it("AC1 — 'error' keeps accumulating past the threshold (3→4)", () => {
    expect(nextFailureCount(3, "error")).toBe(4);
  });

  // ── ok resets ──────────────────────────────────────────────────────────

  it("AC2 — 'ok' from a positive count → 0", () => {
    expect(nextFailureCount(5, "ok")).toBe(0);
  });

  it("AC2 — 'ok' from 0 stays 0", () => {
    expect(nextFailureCount(0, "ok")).toBe(0);
  });

  // ── skipped is a no-op ─────────────────────────────────────────────────

  it("AC3 — 'skipped' leaves a positive count unchanged", () => {
    expect(nextFailureCount(2, "skipped")).toBe(2);
  });

  it("AC3 — 'skipped' leaves zero unchanged", () => {
    expect(nextFailureCount(0, "skipped")).toBe(0);
  });

  // ── mixed sequence ─────────────────────────────────────────────────────

  it("mixed sequence: error, skipped, error, error → 3 (skipped doesn't break the streak)", () => {
    let count = 0;
    count = nextFailureCount(count, "error"); // 1
    count = nextFailureCount(count, "skipped"); // 1 (unchanged)
    count = nextFailureCount(count, "error"); // 2
    count = nextFailureCount(count, "error"); // 3
    expect(count).toBe(3);
  });

  it("mixed sequence: error, error, ok, error → 1 (ok fully resets, not just decrements)", () => {
    let count = 0;
    count = nextFailureCount(count, "error"); // 1
    count = nextFailureCount(count, "error"); // 2
    count = nextFailureCount(count, "ok"); // 0
    count = nextFailureCount(count, "error"); // 1
    expect(count).toBe(1);
  });
});

describe("chipVisible", () => {
  it("AC4 — below threshold (0, 1, 2) → false", () => {
    expect(chipVisible(0)).toBe(false);
    expect(chipVisible(1)).toBe(false);
    expect(chipVisible(2)).toBe(false);
  });

  it("AC4 — at threshold boundary (3) → true", () => {
    expect(chipVisible(SAVE_FAILURE_CHIP_THRESHOLD)).toBe(true);
  });

  it("AC4 — above threshold (4) → true", () => {
    expect(chipVisible(4)).toBe(true);
  });
});
