import { describe, expect, it } from "vitest";

import { adminSurfacesForRole } from "@/features/admin/admin-surfaces";
import type { Role } from "@/features/admin/types";

// Regression guard for the "unlisted" invariant, mirroring
// kit/admin-courses/kit-admin-courses-surface.test.ts.
//
// The admin course-editor composition variant board is a REAL route (the
// component-first method requires judging composition directions at real
// width, against the real (app) shell — not an HTML prototype), but it is a
// review surface and must never appear in anyone's navigation. It lives at
// "/kit/course-editor", outside the "/admin" prefix, so the existing
// "/admin/kit" guard (src/app/(app)/admin/kit/kit-surface.test.ts) can't see
// it either — this file is the guard that covers this board specifically.
//
// The other nav source, the sidebar's own hardcoded NAV_ITEMS, is guarded in
// app-sidebar.test.ts by rendering the component; see the companion test
// there.

const ALL_ROLES: (Role | null)[] = ["admin", "teacher", "student", null];

describe("admin course-editor kit board stays unlisted", () => {
  it.each(ALL_ROLES)("adminSurfacesForRole(%s) has no /kit surface", (role) => {
    const surfaces = adminSurfacesForRole(role);

    for (const surface of surfaces) {
      expect(surface.href.startsWith("/kit")).toBe(false);
    }
  });

  it("admin (which sees the full catalog) still has no /kit/course-editor surface", () => {
    const surfaces = adminSurfacesForRole("admin");

    expect(surfaces.some((surface) => surface.href.startsWith("/kit/course-editor"))).toBe(false);
  });
});
