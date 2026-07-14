// D4/D8 — pure enforcement predicate for the forced password-change gate.
// No I/O: just reads the `mustChangePassword` additionalField off a user-shaped
// object. Kept pure so session-guard.server.ts and the forced route can both
// depend on it without pulling in Better Auth/Prisma for a unit test.

import { describe, it, expect } from "vitest";

import { shouldForcePasswordChange } from "./must-change-password";

describe("shouldForcePasswordChange", () => {
  it("returns true when mustChangePassword is true", () => {
    expect(shouldForcePasswordChange({ mustChangePassword: true })).toBe(true);
  });

  it("returns false when mustChangePassword is false", () => {
    expect(shouldForcePasswordChange({ mustChangePassword: false })).toBe(false);
  });

  it("returns false when mustChangePassword is undefined", () => {
    expect(shouldForcePasswordChange({})).toBe(false);
  });

  it("returns false when the user is null", () => {
    expect(shouldForcePasswordChange(null)).toBe(false);
  });

  it("returns false when the user is undefined", () => {
    expect(shouldForcePasswordChange(undefined)).toBe(false);
  });
});
