import { describe, expect, it } from "vitest";
import { isEnrollmentExpired } from "./enrollment-expiry";

describe("isEnrollmentExpired", () => {
  it("returns false for a lifetime enrollment (expiresAt null)", () => {
    expect(isEnrollmentExpired(null)).toBe(false);
  });

  it("returns false when expiresAt is in the future", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    const future = new Date("2026-06-02T00:00:00Z");
    expect(isEnrollmentExpired(future, now)).toBe(false);
  });

  it("returns true when expiresAt is in the past", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    const past = new Date("2026-05-01T00:00:00Z");
    expect(isEnrollmentExpired(past, now)).toBe(true);
  });

  it("returns true when expiresAt exactly equals now (non-strict boundary)", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    expect(isEnrollmentExpired(new Date(now.getTime()), now)).toBe(true);
  });
});
