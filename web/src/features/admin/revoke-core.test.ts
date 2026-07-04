import { describe, it, expect } from "vitest";
import { revokeEnrollment } from "./revoke-core";
import type { RevokeStores } from "./revoke-core";
import type { Role } from "./types";

// Branch B — T6: pure revoke-enrollment decision logic.
//
// Test-1 (locked decision from the reviewed plan): revoke of a missing
// enrollment is an idempotent no-op → ok. The authz gate MUST run BEFORE
// deleteByUserCourse, so a teacher cannot probe foreign courses by
// revoking-missing. Each fake below records call counts so we can assert
// deleteByUserCourse was NEVER invoked on a refused gate.

function makeStores(opts: {
  role: Role | null;
  ownsCourse?: boolean;
  deleteCount?: number;
}): { stores: RevokeStores; deleteCalls: Array<{ userId: string; courseId: string }> } {
  const deleteCalls: Array<{ userId: string; courseId: string }> = [];

  const stores: RevokeStores = {
    roleStore: {
      async getUserRole() {
        return opts.role;
      },
    },
    courseStore: {
      async isCourseTaughtBy() {
        return opts.ownsCourse ?? false;
      },
      async findPolicy() {
        return null;
      },
      async listForSelect() {
        return [];
      },
      async listOwnedBy() {
        return [];
      },
    },
    enrollmentWriteStore: {
      async create() {
        // not used by revoke
      },
      async deleteByUserCourse(userId: string, courseId: string) {
        deleteCalls.push({ userId, courseId });
        return opts.deleteCount ?? 0;
      },
    },
  };

  return { stores, deleteCalls };
}

const input = { actorUserId: "actor-1", courseId: "course-1", studentUserId: "student-1" };

describe("revokeEnrollment", () => {
  it("student role → refused not_staff, deleteByUserCourse never called", async () => {
    const { stores, deleteCalls } = makeStores({ role: "student" });
    const result = await revokeEnrollment(stores, input);
    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(deleteCalls).toHaveLength(0);
  });

  it("null role (deleted user) → refused not_staff, deleteByUserCourse never called", async () => {
    const { stores, deleteCalls } = makeStores({ role: null });
    const result = await revokeEnrollment(stores, input);
    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(deleteCalls).toHaveLength(0);
  });

  it("teacher not owning course → refused not_owner, deleteByUserCourse never called", async () => {
    const { stores, deleteCalls } = makeStores({ role: "teacher", ownsCourse: false });
    const result = await revokeEnrollment(stores, input);
    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(deleteCalls).toHaveLength(0);
  });

  it("teacher owning course → deletes and returns removed count", async () => {
    const { stores, deleteCalls } = makeStores({ role: "teacher", ownsCourse: true, deleteCount: 1 });
    const result = await revokeEnrollment(stores, input);
    expect(result).toEqual({ ok: true, removed: 1 });
    expect(deleteCalls).toEqual([{ userId: "student-1", courseId: "course-1" }]);
  });

  it("admin, existing enrollment → {ok:true, removed:1}", async () => {
    const { stores, deleteCalls } = makeStores({ role: "admin", deleteCount: 1 });
    const result = await revokeEnrollment(stores, input);
    expect(result).toEqual({ ok: true, removed: 1 });
    expect(deleteCalls).toEqual([{ userId: "student-1", courseId: "course-1" }]);
  });

  it("admin, missing enrollment (deleteByUserCourse returns 0) → {ok:true, removed:0} idempotent", async () => {
    const { stores, deleteCalls } = makeStores({ role: "admin", deleteCount: 0 });
    const result = await revokeEnrollment(stores, input);
    expect(result).toEqual({ ok: true, removed: 0 });
    expect(deleteCalls).toEqual([{ userId: "student-1", courseId: "course-1" }]);
  });
});
