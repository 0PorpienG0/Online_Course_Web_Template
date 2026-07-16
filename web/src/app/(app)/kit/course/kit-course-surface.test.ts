import { describe, expect, it } from "vitest";

import { adminSurfacesForRole } from "@/features/admin/admin-surfaces";
import type { Role } from "@/features/admin/types";

// Regression guard for the "unlisted" invariant, the sibling of
// src/app/(app)/admin/kit/kit-surface.test.ts.
//
// The course-home variant board is a REAL route (locked decision Q6: a real
// route, not an HTML prototype — only the real (app) shell can judge a
// responsive composition), but it is a review surface and must never appear in
// anyone's navigation. That existing guard scans for "/admin/kit"; this board
// lives at "/kit/course" instead — OUTSIDE the /admin prefix, and therefore
// invisible to it. Without this file the board could be linked into the admin
// registry and no test would notice.
//
// The other nav source, the sidebar's own hardcoded NAV_ITEMS, is guarded in
// app-sidebar.test.ts by rendering the component; see the companion test there.

const ALL_ROLES: (Role | null)[] = ["admin", "teacher", "student", null];

describe("course-home kit board stays unlisted", () => {
  it.each(ALL_ROLES)("adminSurfacesForRole(%s) has no /kit surface", (role) => {
    const surfaces = adminSurfacesForRole(role);

    for (const surface of surfaces) {
      expect(surface.href.startsWith("/kit")).toBe(false);
    }
  });

  it("admin (which sees the full catalog) still has no /kit/course surface", () => {
    const surfaces = adminSurfacesForRole("admin");

    expect(surfaces.some((surface) => surface.href.startsWith("/kit/course"))).toBe(false);
  });
});
