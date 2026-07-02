import { describe, expect, it } from "vitest";

import { resolveAdminAccess } from "./admin-access-core";

// T8 — pure decision table for the /admin route-guard layout (Arch-2).
// Logged-out always bounces to login regardless of role; among authenticated
// users only teacher/admin get in, student/null are denied (sent to /courses).

describe("resolveAdminAccess", () => {
  it("unauthenticated -> login, regardless of role", () => {
    expect(
      resolveAdminAccess({ authenticated: false, role: null }),
    ).toBe("login");
    expect(
      resolveAdminAccess({ authenticated: false, role: "admin" }),
    ).toBe("login");
    expect(
      resolveAdminAccess({ authenticated: false, role: "teacher" }),
    ).toBe("login");
    expect(
      resolveAdminAccess({ authenticated: false, role: "student" }),
    ).toBe("login");
  });

  it("authenticated admin -> allow", () => {
    expect(
      resolveAdminAccess({ authenticated: true, role: "admin" }),
    ).toBe("allow");
  });

  it("authenticated teacher -> allow", () => {
    expect(
      resolveAdminAccess({ authenticated: true, role: "teacher" }),
    ).toBe("allow");
  });

  it("authenticated student -> deny", () => {
    expect(
      resolveAdminAccess({ authenticated: true, role: "student" }),
    ).toBe("deny");
  });

  it("authenticated with null role -> deny", () => {
    expect(
      resolveAdminAccess({ authenticated: true, role: null }),
    ).toBe("deny");
  });
});
