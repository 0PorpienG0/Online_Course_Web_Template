import { describe, it, expect } from "vitest";
import { computeRefreshDelay } from "./compute-refresh-delay";

// ER5 — pure re-mint scheduling arithmetic. Seconds in, milliseconds out,
// clamped to >= 0. No React, no DOM, no timers.
describe("computeRefreshDelay", () => {
  it("normal case: returns a positive delay in ms, buffered before expiry", () => {
    // expires 300s out, refresh 30s early → (300 - 30 - 0) = 270s = 270_000ms.
    expect(computeRefreshDelay(300, 0, 30)).toBe(270_000);
  });

  it("accounts for a nonzero now (wall-clock offset does not matter, only the gap)", () => {
    // expires = now + 300; buffer 30 → 270s regardless of the absolute `now`.
    const now = 1_000_000;
    expect(computeRefreshDelay(now + 300, now, 30)).toBe(270_000);
  });

  it("already expired (expires <= now) → clamped to 0 (re-mint immediately)", () => {
    expect(computeRefreshDelay(100, 100, 0)).toBe(0); // exactly now
    expect(computeRefreshDelay(90, 100, 0)).toBe(0); // already past
  });

  it("buffer pushes the delay negative → clamped to 0", () => {
    // expires only 10s out but buffer is 30s → (10 - 30) = -20s → clamp 0.
    expect(computeRefreshDelay(10, 0, 30)).toBe(0);
  });

  it("exact boundary: (expires - buffer) === now → 0", () => {
    // now sits exactly on the refresh point → zero delay, no negative.
    expect(computeRefreshDelay(330, 300, 30)).toBe(0);
  });

  it("one second of headroom → 1000ms", () => {
    expect(computeRefreshDelay(331, 300, 30)).toBe(1000);
  });
});
