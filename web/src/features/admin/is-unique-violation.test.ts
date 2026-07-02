import { describe, expect, it } from "vitest";
import { isUniqueViolation } from "./is-unique-violation";

describe("isUniqueViolation", () => {
  it("returns true for a minimal P2002 shape", () => {
    expect(isUniqueViolation({ code: "P2002" })).toBe(true);
  });

  it("returns true for a realistic PrismaClientKnownRequestError shape", () => {
    expect(
      isUniqueViolation({
        name: "PrismaClientKnownRequestError",
        code: "P2002",
        meta: { target: ["userId", "courseId"] },
      })
    ).toBe(true);
  });

  it("returns false for a different Prisma error code", () => {
    expect(isUniqueViolation({ code: "P2003" })).toBe(false);
  });

  it("returns false for a plain Error", () => {
    expect(isUniqueViolation(new Error("boom"))).toBe(false);
  });

  it("returns false for a plain object with no code", () => {
    expect(isUniqueViolation({})).toBe(false);
  });

  it("returns false for null", () => {
    expect(isUniqueViolation(null)).toBe(false);
  });

  it("returns false for undefined", () => {
    expect(isUniqueViolation(undefined)).toBe(false);
  });

  it("returns false for a bare string", () => {
    expect(isUniqueViolation("P2002")).toBe(false);
  });
});
