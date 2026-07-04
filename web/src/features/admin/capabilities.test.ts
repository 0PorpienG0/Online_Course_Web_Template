import { describe, it, expect } from "vitest";
import { authorizeAdminAction } from "./capabilities";

// Branch B — T1: pure authorization matrix for admin-direct enrollment
// provisioning. Exhaustive coverage of every cell in the truth table: 4
// actions ("enroll" | "revoke" | "forceRelease" | "register") × 4 role states
// (admin, teacher-owns, teacher-not-owns, student, null). Mirrors
// authorize-lesson.ts / lease-core.ts style: reason-typed refusals, named
// branches, exact toEqual. "register" is ok for both admin and teacher,
// unconditionally — it is not course-scoped, so ownsCourse never matters.

describe("authorizeAdminAction", () => {
  // ── role: admin → ok for ALL actions, regardless of ownsCourse ────────────

  describe("role: admin", () => {
    it("enroll: ok, ownsCourse true", () => {
      const result = authorizeAdminAction({ action: "enroll", role: "admin", ownsCourse: true });
      expect(result).toEqual({ ok: true });
    });

    it("enroll: ok, ownsCourse false — admin doesn't need ownership", () => {
      const result = authorizeAdminAction({ action: "enroll", role: "admin", ownsCourse: false });
      expect(result).toEqual({ ok: true });
    });

    it("revoke: ok, ownsCourse true", () => {
      const result = authorizeAdminAction({ action: "revoke", role: "admin", ownsCourse: true });
      expect(result).toEqual({ ok: true });
    });

    it("revoke: ok, ownsCourse false — admin doesn't need ownership", () => {
      const result = authorizeAdminAction({ action: "revoke", role: "admin", ownsCourse: false });
      expect(result).toEqual({ ok: true });
    });

    it("forceRelease: ok, ownsCourse true", () => {
      const result = authorizeAdminAction({
        action: "forceRelease",
        role: "admin",
        ownsCourse: true,
      });
      expect(result).toEqual({ ok: true });
    });

    it("forceRelease: ok, ownsCourse false — admin-only action, admin always passes", () => {
      const result = authorizeAdminAction({
        action: "forceRelease",
        role: "admin",
        ownsCourse: false,
      });
      expect(result).toEqual({ ok: true });
    });

    it("register: ok, ownsCourse true", () => {
      const result = authorizeAdminAction({
        action: "register",
        role: "admin",
        ownsCourse: true,
      });
      expect(result).toEqual({ ok: true });
    });

    it("register: ok, ownsCourse false — admin-only action, admin always passes", () => {
      const result = authorizeAdminAction({
        action: "register",
        role: "admin",
        ownsCourse: false,
      });
      expect(result).toEqual({ ok: true });
    });
  });

  // ── role: teacher → enroll/revoke gated by ownsCourse; forceRelease is admin-only ──

  describe("role: teacher", () => {
    it("enroll: ownsCourse true → ok", () => {
      const result = authorizeAdminAction({ action: "enroll", role: "teacher", ownsCourse: true });
      expect(result).toEqual({ ok: true });
    });

    it("enroll: ownsCourse false → not_owner", () => {
      const result = authorizeAdminAction({
        action: "enroll",
        role: "teacher",
        ownsCourse: false,
      });
      expect(result).toEqual({ ok: false, reason: "not_owner" });
    });

    it("revoke: ownsCourse true → ok", () => {
      const result = authorizeAdminAction({ action: "revoke", role: "teacher", ownsCourse: true });
      expect(result).toEqual({ ok: true });
    });

    it("revoke: ownsCourse false → not_owner", () => {
      const result = authorizeAdminAction({
        action: "revoke",
        role: "teacher",
        ownsCourse: false,
      });
      expect(result).toEqual({ ok: false, reason: "not_owner" });
    });

    it("forceRelease: ownsCourse true → admin_only (ownership doesn't rescue it)", () => {
      const result = authorizeAdminAction({
        action: "forceRelease",
        role: "teacher",
        ownsCourse: true,
      });
      expect(result).toEqual({ ok: false, reason: "admin_only" });
    });

    it("forceRelease: ownsCourse false → admin_only", () => {
      const result = authorizeAdminAction({
        action: "forceRelease",
        role: "teacher",
        ownsCourse: false,
      });
      expect(result).toEqual({ ok: false, reason: "admin_only" });
    });

    it("register: ownsCourse true → ok (not course-scoped)", () => {
      const result = authorizeAdminAction({
        action: "register",
        role: "teacher",
        ownsCourse: true,
      });
      expect(result).toEqual({ ok: true });
    });

    it("register: ownsCourse false → ok (teachers may register unconditionally)", () => {
      const result = authorizeAdminAction({
        action: "register",
        role: "teacher",
        ownsCourse: false,
      });
      expect(result).toEqual({ ok: true });
    });
  });

  // ── role: student → always not_staff, for every action, regardless of ownsCourse ──

  describe("role: student", () => {
    it("enroll: not_staff", () => {
      const result = authorizeAdminAction({ action: "enroll", role: "student", ownsCourse: true });
      expect(result).toEqual({ ok: false, reason: "not_staff" });
    });

    it("revoke: not_staff", () => {
      const result = authorizeAdminAction({ action: "revoke", role: "student", ownsCourse: true });
      expect(result).toEqual({ ok: false, reason: "not_staff" });
    });

    it("forceRelease: not_staff", () => {
      const result = authorizeAdminAction({
        action: "forceRelease",
        role: "student",
        ownsCourse: true,
      });
      expect(result).toEqual({ ok: false, reason: "not_staff" });
    });

    it("enroll: not_staff even when ownsCourse false", () => {
      const result = authorizeAdminAction({
        action: "enroll",
        role: "student",
        ownsCourse: false,
      });
      expect(result).toEqual({ ok: false, reason: "not_staff" });
    });

    it("register: not_staff", () => {
      const result = authorizeAdminAction({
        action: "register",
        role: "student",
        ownsCourse: true,
      });
      expect(result).toEqual({ ok: false, reason: "not_staff" });
    });
  });

  // ── role: null (deleted user / missing role) → always not_staff ───────────

  describe("role: null", () => {
    it("enroll: not_staff", () => {
      const result = authorizeAdminAction({ action: "enroll", role: null, ownsCourse: true });
      expect(result).toEqual({ ok: false, reason: "not_staff" });
    });

    it("revoke: not_staff", () => {
      const result = authorizeAdminAction({ action: "revoke", role: null, ownsCourse: false });
      expect(result).toEqual({ ok: false, reason: "not_staff" });
    });

    it("forceRelease: not_staff", () => {
      const result = authorizeAdminAction({
        action: "forceRelease",
        role: null,
        ownsCourse: false,
      });
      expect(result).toEqual({ ok: false, reason: "not_staff" });
    });

    it("register: not_staff", () => {
      const result = authorizeAdminAction({
        action: "register",
        role: null,
        ownsCourse: false,
      });
      expect(result).toEqual({ ok: false, reason: "not_staff" });
    });
  });
});
