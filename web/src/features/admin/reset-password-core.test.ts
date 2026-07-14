import { describe, it, expect } from "vitest";
import { resetStudentPassword } from "./reset-password-core";
import type { ResetPasswordStores } from "./reset-password-core";
import type { Role } from "./types";

// ST-3: pure admin-gated password-reset decision logic. Mirrors
// register-core.test.ts's in-memory-fake pattern. The authz gate MUST run
// BEFORE passwordResetStore.resetPassword (and before generating a temp
// password) — a non-admin actor must trigger ZERO resetPassword calls.
// Input validation MUST run before even the role lookup — invalid input
// never touches any store.

function makeStores(opts: { role?: Role | null }): {
  stores: ResetPasswordStores;
  roleCalls: { count: number };
  resetCalls: Array<{ userId: string; newPassword: string }>;
} {
  const roleCalls = { count: 0 };
  const resetCalls: Array<{ userId: string; newPassword: string }> = [];

  const stores: ResetPasswordStores = {
    roleStore: {
      async getUserRole() {
        roleCalls.count++;
        return opts.role ?? null;
      },
    },
    passwordResetStore: {
      async resetPassword(userId, newPassword) {
        resetCalls.push({ userId, newPassword });
      },
    },
  };

  return { stores, roleCalls, resetCalls };
}

const baseInput = { actorUserId: "actor-1", targetUserId: "target-1" };

describe("resetStudentPassword", () => {
  it("admin actor → ok:true with tempPassword (len >= 12); resetPassword called once with matching (targetUserId, tempPassword)", async () => {
    const { stores, resetCalls } = makeStores({ role: "admin" });
    const result = await resetStudentPassword(stores, baseInput);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok");
    expect(typeof result.tempPassword).toBe("string");
    expect(result.tempPassword.length).toBeGreaterThanOrEqual(12);

    expect(resetCalls).toHaveLength(1);
    expect(resetCalls[0]).toEqual({
      userId: "target-1",
      newPassword: result.tempPassword,
    });
  });

  it("teacher actor → refused admin_only, resetPassword never called", async () => {
    const { stores, resetCalls } = makeStores({ role: "teacher" });
    const result = await resetStudentPassword(stores, baseInput);
    expect(result).toEqual({ ok: false, reason: "admin_only" });
    expect(resetCalls).toHaveLength(0);
  });

  it("student actor → refused not_staff, resetPassword never called", async () => {
    const { stores, resetCalls } = makeStores({ role: "student" });
    const result = await resetStudentPassword(stores, baseInput);
    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(resetCalls).toHaveLength(0);
  });

  it("null role (deleted user) → refused not_staff, resetPassword never called", async () => {
    const { stores, resetCalls } = makeStores({ role: null });
    const result = await resetStudentPassword(stores, baseInput);
    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(resetCalls).toHaveLength(0);
  });

  it("empty targetUserId → invalid_input, zero store calls (not even getUserRole)", async () => {
    const { stores, roleCalls, resetCalls } = makeStores({ role: "admin" });
    const result = await resetStudentPassword(stores, { ...baseInput, targetUserId: "" });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(resetCalls).toHaveLength(0);
  });

  it("whitespace-only targetUserId → invalid_input, zero store calls", async () => {
    const { stores, roleCalls, resetCalls } = makeStores({ role: "admin" });
    const result = await resetStudentPassword(stores, { ...baseInput, targetUserId: "   " });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(resetCalls).toHaveLength(0);
  });
});
