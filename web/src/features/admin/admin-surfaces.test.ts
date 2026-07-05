import { describe, it, expect } from "vitest";
import { adminSurfacesForRole } from "./admin-surfaces";
import { authorizeAdminAction } from "./capabilities";
import type { AdminAction, Role } from "./types";

// T2 — exhaustive truth table for the admin surface registry. Mirrors the
// style of capabilities.test.ts: describe per role, exact assertions on the
// derived, filtered catalog. A trailing consistency test guards against the
// registry ever drifting from authorizeAdminAction (the real gate).

const ALL_ACTIONS: AdminAction[] = [
  "createCourse",
  "enroll",
  "register",
  "revoke",
  "forceRelease",
];

describe("adminSurfacesForRole", () => {
  it("admin and teacher see Courses; student and null do not (T3)", () => {
    expect(adminSurfacesForRole("admin").map((s) => s.label)).toContain("Courses");
    expect(adminSurfacesForRole("teacher").map((s) => s.label)).toContain("Courses");
    expect(adminSurfacesForRole("student").map((s) => s.label)).not.toContain("Courses");
    expect(adminSurfacesForRole(null).map((s) => s.label)).not.toContain("Courses");
  });

  describe("role: admin", () => {
    it("returns all 5 surfaces, in header-nav order", () => {
      const surfaces = adminSurfacesForRole("admin");

      expect(surfaces).toEqual([
        {
          label: "Courses",
          href: "/admin/courses",
          description: "Create and manage courses — metadata, access policy, and content.",
          action: "createCourse",
        },
        {
          label: "Enroll",
          href: "/admin/enroll",
          description: "Grant learners access to a course — one at a time or in bulk.",
          action: "enroll",
        },
        {
          label: "Register",
          href: "/admin/register",
          description: "Create a new student account with a temporary password.",
          action: "register",
        },
        {
          label: "Revoke",
          href: "/admin/revoke",
          description: "Remove a learner's access to the courses they're enrolled in.",
          action: "revoke",
        },
        {
          label: "Leases",
          href: "/admin/leases",
          description: "View active playback sessions and force-release them.",
          action: "forceRelease",
        },
      ]);
    });
  });

  describe("role: teacher", () => {
    it("returns exactly 4 surfaces — Courses, Enroll, Register, Revoke", () => {
      const surfaces = adminSurfacesForRole("teacher");

      expect(surfaces.map((s) => s.label)).toEqual([
        "Courses",
        "Enroll",
        "Register",
        "Revoke",
      ]);
    });

    it("filters out Leases (forceRelease is admin-only)", () => {
      const surfaces = adminSurfacesForRole("teacher");

      expect(surfaces.find((s) => s.label === "Leases")).toBeUndefined();
      expect(surfaces.find((s) => s.action === "forceRelease")).toBeUndefined();
    });
  });

  describe("role: student", () => {
    it("returns []", () => {
      expect(adminSurfacesForRole("student")).toEqual([]);
    });
  });

  describe("role: null", () => {
    it("returns []", () => {
      expect(adminSurfacesForRole(null)).toEqual([]);
    });
  });

  // ── Consistency guard: the registry must never drift from authorizeAdminAction ──

  describe("derivation consistency with authorizeAdminAction", () => {
    const roles: (Role | null)[] = ["admin", "teacher", "student", null];

    for (const role of roles) {
      it(`role ${String(role)}: every returned surface is authorized, every omitted surface is not`, () => {
        const surfaces = adminSurfacesForRole(role);
        const returnedActions = new Set(surfaces.map((s) => s.action));

        for (const action of ALL_ACTIONS) {
          const authorized = authorizeAdminAction({ action, role, ownsCourse: true }).ok;
          expect(returnedActions.has(action)).toBe(authorized);
        }
      });
    }
  });
});
