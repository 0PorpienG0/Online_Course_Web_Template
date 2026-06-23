// Lane D — formatTime unit tests.
//
// Acceptance criteria (from brief):
//   0       → "0:00"
//   5       → "0:05"
//   65      → "1:05"
//   3661    → "1:01:01"
//   NaN     → "0:00"
//   -3      → "0:00"
//   Infinity → "0:00"

import { describe, it, expect } from "vitest";
import { formatTime } from "./format-time";

describe("formatTime", () => {
  it('returns "0:00" for 0', () => {
    expect(formatTime(0)).toBe("0:00");
  });

  it('returns "0:05" for 5 seconds', () => {
    expect(formatTime(5)).toBe("0:05");
  });

  it('returns "1:05" for 65 seconds', () => {
    expect(formatTime(65)).toBe("1:05");
  });

  it('returns "1:01:01" for 3661 seconds (≥ 1 hour)', () => {
    expect(formatTime(3661)).toBe("1:01:01");
  });

  it('returns "0:00" for NaN', () => {
    expect(formatTime(NaN)).toBe("0:00");
  });

  it('returns "0:00" for negative values', () => {
    expect(formatTime(-3)).toBe("0:00");
  });

  it('returns "0:00" for Infinity', () => {
    expect(formatTime(Infinity)).toBe("0:00");
  });

  it('returns "0:59" for 59 seconds', () => {
    expect(formatTime(59)).toBe("0:59");
  });

  it('returns "1:00" for 60 seconds', () => {
    expect(formatTime(60)).toBe("1:00");
  });

  it('returns "59:59" for 3599 seconds (just under 1 hour)', () => {
    expect(formatTime(3599)).toBe("59:59");
  });

  it('returns "1:00:00" for 3600 seconds (exactly 1 hour)', () => {
    expect(formatTime(3600)).toBe("1:00:00");
  });

  it('returns "2:00:00" for 7200 seconds', () => {
    expect(formatTime(7200)).toBe("2:00:00");
  });

  it("truncates fractional seconds (does not round up)", () => {
    // 65.9 should be "1:05", not "1:06"
    expect(formatTime(65.9)).toBe("1:05");
  });
});
