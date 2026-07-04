import { describe, it, expect } from "vitest";
import { registerStudent } from "./register-core";
import type { RegisterStores } from "./register-core";
import type { Role } from "./types";

// T4: pure admin-direct student registration decision logic. Mirrors
// revoke-core.test.ts's in-memory-fake pattern. The authz gate MUST run
// BEFORE userProvisionStore.createStudent — a non-admin actor must trigger
// ZERO createStudent calls. Input validation MUST run before even the role
// lookup — invalid input never touches any store.

function makeStores(opts: {
  role?: Role | null;
  createResult?: { ok: true; userId: string } | { ok: false; reason: "email_in_use" };
}): {
  stores: RegisterStores;
  roleCalls: { count: number };
  createCalls: Array<{ email: string; name: string; password: string }>;
} {
  const roleCalls = { count: 0 };
  const createCalls: Array<{ email: string; name: string; password: string }> = [];

  const stores: RegisterStores = {
    roleStore: {
      async getUserRole() {
        roleCalls.count++;
        return opts.role ?? null;
      },
    },
    userProvisionStore: {
      async createStudent(input) {
        createCalls.push(input);
        return opts.createResult ?? { ok: true, userId: "new-user-1" };
      },
    },
  };

  return { stores, roleCalls, createCalls };
}

const baseInput = { actorUserId: "actor-1", email: "student@example.com", name: "Student One" };

describe("registerStudent", () => {
  it("admin actor → ok:true with userId and tempPassword (len >= 12); createStudent called once with matching password", async () => {
    const { stores, createCalls } = makeStores({ role: "admin", createResult: { ok: true, userId: "new-user-1" } });
    const result = await registerStudent(stores, baseInput);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok");
    expect(result.userId).toBe("new-user-1");
    expect(typeof result.tempPassword).toBe("string");
    expect(result.tempPassword.length).toBeGreaterThanOrEqual(12);

    expect(createCalls).toHaveLength(1);
    expect(createCalls[0]).toEqual({
      email: "student@example.com",
      name: "Student One",
      password: result.tempPassword,
    });
  });

  it("teacher actor → ok:true with userId and tempPassword (len >= 12); createStudent called once with matching password", async () => {
    const { stores, createCalls } = makeStores({ role: "teacher", createResult: { ok: true, userId: "new-user-1" } });
    const result = await registerStudent(stores, baseInput);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok");
    expect(result.userId).toBe("new-user-1");
    expect(typeof result.tempPassword).toBe("string");
    expect(result.tempPassword.length).toBeGreaterThanOrEqual(12);

    expect(createCalls).toHaveLength(1);
    expect(createCalls[0]).toEqual({
      email: "student@example.com",
      name: "Student One",
      password: result.tempPassword,
    });
  });

  it("student actor → refused not_staff, createStudent never called", async () => {
    const { stores, createCalls } = makeStores({ role: "student" });
    const result = await registerStudent(stores, baseInput);
    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(createCalls).toHaveLength(0);
  });

  it("null role (deleted user) → refused not_staff, createStudent never called", async () => {
    const { stores, createCalls } = makeStores({ role: null });
    const result = await registerStudent(stores, baseInput);
    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(createCalls).toHaveLength(0);
  });

  it("duplicate email → email_in_use", async () => {
    const { stores } = makeStores({ role: "admin", createResult: { ok: false, reason: "email_in_use" } });
    const result = await registerStudent(stores, baseInput);
    expect(result).toEqual({ ok: false, reason: "email_in_use" });
  });

  it("empty name → invalid_input, zero store calls (not even getUserRole)", async () => {
    const { stores, roleCalls, createCalls } = makeStores({ role: "admin" });
    const result = await registerStudent(stores, { ...baseInput, name: "   " });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createCalls).toHaveLength(0);
  });

  it("empty email → invalid_input, zero store calls", async () => {
    const { stores, roleCalls, createCalls } = makeStores({ role: "admin" });
    const result = await registerStudent(stores, { ...baseInput, email: "   " });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createCalls).toHaveLength(0);
  });

  it("malformed email (no @ or no dot after it) → invalid_input, zero store calls", async () => {
    const { stores, roleCalls, createCalls } = makeStores({ role: "admin" });
    const result = await registerStudent(stores, { ...baseInput, email: "foo" });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createCalls).toHaveLength(0);
  });

  it("email and name are trimmed before being passed to createStudent", async () => {
    const { stores, createCalls } = makeStores({ role: "admin" });
    await registerStudent(stores, {
      actorUserId: "actor-1",
      email: "  student@example.com  ",
      name: "  Student One  ",
    });
    expect(createCalls).toHaveLength(1);
    expect(createCalls[0].email).toBe("student@example.com");
    expect(createCalls[0].name).toBe("Student One");
  });
});
