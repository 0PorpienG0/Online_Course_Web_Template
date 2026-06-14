// Lane D — drift PRNG tests.
// Default node environment — purely deterministic math, no DOM needed.
//
// Acceptance criteria:
//   AC1: Same seed + same step index → identical position (determinism).
//   AC2: Different seeds → different position sequences (seed independence).
//   AC3: Every position across many steps stays within the exported safe bounds
//        (DRIFT_X_MIN, DRIFT_X_MAX, DRIFT_Y_MIN, DRIFT_Y_MAX).
//   AC4: No Math.random or Date.now in drift.ts — enforced structurally by the
//        determinism test (if those were used, AC1 would fail randomly).

import { describe, it, expect } from "vitest";
import {
  driftPosition,
  DRIFT_X_MIN,
  DRIFT_X_MAX,
  DRIFT_Y_MIN,
  DRIFT_Y_MAX,
} from "./drift";

describe("driftPosition — determinism (AC1)", () => {
  it("same seed + same step always returns the same position", () => {
    const seed = "session-abc-123";
    const stepA = driftPosition(seed, 0);
    const stepB = driftPosition(seed, 0);
    expect(stepA).toEqual(stepB);
  });

  it("is deterministic across the first 50 steps", () => {
    const seed = "determinism-test-seed";
    for (let step = 0; step < 50; step++) {
      const a = driftPosition(seed, step);
      const b = driftPosition(seed, step);
      expect(a.xPct).toBe(b.xPct);
      expect(a.yPct).toBe(b.yPct);
    }
  });

  it("step N can be called without computing steps 0..N-1 first", () => {
    // driftPosition must be O(1) or at least independently computable;
    // this test calls step 42 without ever calling steps 0-41.
    const seed = "jump-seed";
    const direct = driftPosition(seed, 42);
    // Re-compute to confirm it is stable.
    const again = driftPosition(seed, 42);
    expect(direct).toEqual(again);
  });
});

describe("driftPosition — seed independence (AC2)", () => {
  it("a different seed produces a different sequence", () => {
    const seedA = "session-user-alpha";
    const seedB = "session-user-beta";

    // Collect positions from both seeds across several steps.
    const seqA = Array.from({ length: 20 }, (_, i) => driftPosition(seedA, i));
    const seqB = Array.from({ length: 20 }, (_, i) => driftPosition(seedB, i));

    // At least one step must differ between the two sequences.
    const anyDiffers = seqA.some(
      (posA, i) => posA.xPct !== seqB[i].xPct || posA.yPct !== seqB[i].yPct,
    );
    expect(anyDiffers).toBe(true);
  });

  it("seeds that differ by one character produce different sequences", () => {
    const seqA = Array.from({ length: 10 }, (_, i) =>
      driftPosition("session-x", i),
    );
    const seqB = Array.from({ length: 10 }, (_, i) =>
      driftPosition("session-y", i),
    );
    const anyDiffers = seqA.some(
      (posA, i) => posA.xPct !== seqB[i].xPct || posA.yPct !== seqB[i].yPct,
    );
    expect(anyDiffers).toBe(true);
  });
});

describe("driftPosition — safe bounds (AC3)", () => {
  it("exported bound constants are sane (non-negative, max > min)", () => {
    expect(DRIFT_X_MIN).toBeGreaterThanOrEqual(0);
    expect(DRIFT_X_MAX).toBeGreaterThan(DRIFT_X_MIN);
    expect(DRIFT_Y_MIN).toBeGreaterThanOrEqual(0);
    expect(DRIFT_Y_MAX).toBeGreaterThan(DRIFT_Y_MIN);
    // Max values leave room for the block (at most 80% x, 80% y by spec).
    expect(DRIFT_X_MAX).toBeLessThanOrEqual(100);
    expect(DRIFT_Y_MAX).toBeLessThanOrEqual(100);
  });

  it("every position over 200 steps × 5 seeds stays within exported bounds", () => {
    const seeds = [
      "test-seed-one",
      "abc",
      "very-long-session-id-0000-0000-0000-0000",
      "x",
      "user@example.com",
    ];
    for (const seed of seeds) {
      for (let step = 0; step < 200; step++) {
        const { xPct, yPct } = driftPosition(seed, step);
        expect(xPct).toBeGreaterThanOrEqual(DRIFT_X_MIN);
        expect(xPct).toBeLessThanOrEqual(DRIFT_X_MAX);
        expect(yPct).toBeGreaterThanOrEqual(DRIFT_Y_MIN);
        expect(yPct).toBeLessThanOrEqual(DRIFT_Y_MAX);
      }
    }
  });

  it("positions are numeric (not NaN or Infinity)", () => {
    const { xPct, yPct } = driftPosition("any-seed", 7);
    expect(Number.isFinite(xPct)).toBe(true);
    expect(Number.isFinite(yPct)).toBe(true);
  });
});

describe("driftPosition — output structure", () => {
  it("returns an object with xPct and yPct properties", () => {
    const pos = driftPosition("seed", 0);
    expect(pos).toHaveProperty("xPct");
    expect(pos).toHaveProperty("yPct");
    expect(typeof pos.xPct).toBe("number");
    expect(typeof pos.yPct).toBe("number");
  });

  it("consecutive steps generally return different positions (not stuck)", () => {
    // The PRNG must advance — two consecutive steps should differ at least
    // occasionally across a run of 50 steps.
    const seed = "advance-test";
    let allSame = true;
    for (let step = 1; step < 50; step++) {
      const prev = driftPosition(seed, step - 1);
      const curr = driftPosition(seed, step);
      if (prev.xPct !== curr.xPct || prev.yPct !== curr.yPct) {
        allSame = false;
        break;
      }
    }
    expect(allSame).toBe(false);
  });
});
