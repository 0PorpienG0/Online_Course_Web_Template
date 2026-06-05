import { describe, it, expect } from "vitest";
import { cn } from "./cn";

// Smoke test that proves the Vitest harness runs. Replaced/augmented by the
// real risk-unit suites (heartbeat, cap boundary, session guard, mint gating).
describe("cn", () => {
  it("joins class names", () => {
    expect(cn("a", "b")).toBe("a b");
  });

  it("lets the last conflicting Tailwind class win", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
  });

  it("drops falsey values", () => {
    expect(cn("a", false, null, undefined, "b")).toBe("a b");
  });
});
