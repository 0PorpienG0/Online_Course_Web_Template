import { describe, expect, it } from "vitest";

import { adminSurfacesForRole } from "@/features/admin/admin-surfaces";
import type { Role } from "@/features/admin/types";

// Regression guard for the "unlisted" invariant: /admin/kit is a real route
// but must never surface in admin nav for ANY role. admin-surfaces.ts keeps
// its full catalog (ADMIN_SURFACES) as a module-private const — it is not
// exported, and on purpose (adminSurfacesForRole is the only sanctioned way
// to read it) — so this suite asserts the invariant through the public API
// instead: for every role the registry can ever be filtered for, including
// the unauthenticated `null` case, no returned surface's href is or starts
// with "/admin/kit". Since "admin" already sees every surface in the full
// catalog (see admin-surfaces.test.ts, "returns all 5 surfaces"), checking
// all roles here is equivalent to checking the whole catalog directly.

const ALL_ROLES: (Role | null)[] = ["admin", "teacher", "student", null];

describe("kit board stays unlisted", () => {
  it.each(ALL_ROLES)("adminSurfacesForRole(%s) has no /admin/kit surface", (role) => {
    const surfaces = adminSurfacesForRole(role);

    for (const surface of surfaces) {
      expect(surface.href).not.toBe("/admin/kit");
      expect(surface.href.startsWith("/admin/kit")).toBe(false);
    }
  });

  it("admin (which sees the full catalog) still has no /admin/kit surface", () => {
    const surfaces = adminSurfacesForRole("admin");

    expect(surfaces.some((surface) => surface.href.startsWith("/admin/kit"))).toBe(false);
  });
});
