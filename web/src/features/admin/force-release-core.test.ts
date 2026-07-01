import { describe, it, expect, vi } from "vitest";
import { forceReleaseLease } from "./force-release-core";
import type { ForceReleaseStores } from "./force-release-core";
import type { Role } from "./types";

// Branch B — T7: pure force-release decision logic. Mirrors capabilities.test.ts
// style: named branches, exact toEqual. The critical invariant under test is
// gate-BEFORE-release — a caller who fails authorizeAdminAction must never
// reach leaseStore.release, proven by asserting zero calls on the fake.

function makeStores(role: Role | null): {
  stores: ForceReleaseStores;
  release: ReturnType<typeof vi.fn>;
} {
  const release = vi.fn().mockResolvedValue(undefined);
  const stores: ForceReleaseStores = {
    roleStore: {
      getUserRole: vi.fn().mockResolvedValue(role),
    },
    leaseStore: {
      release,
    },
  };
  return { stores, release };
}

describe("forceReleaseLease", () => {
  it("admin → ok:true, release called with targetUserId", async () => {
    const { stores, release } = makeStores("admin");

    const result = await forceReleaseLease(stores, {
      actorUserId: "admin-1",
      targetUserId: "target-1",
    });

    expect(result).toEqual({ ok: true });
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith("target-1");
  });

  it("teacher → ok:false, admin_only, release NEVER called (gate before release)", async () => {
    const { stores, release } = makeStores("teacher");

    const result = await forceReleaseLease(stores, {
      actorUserId: "teacher-1",
      targetUserId: "target-1",
    });

    expect(result).toEqual({ ok: false, reason: "admin_only" });
    expect(release).not.toHaveBeenCalled();
  });

  it("student → ok:false, not_staff, release NEVER called", async () => {
    const { stores, release } = makeStores("student");

    const result = await forceReleaseLease(stores, {
      actorUserId: "student-1",
      targetUserId: "target-1",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(release).not.toHaveBeenCalled();
  });

  it("null role (deleted user) → ok:false, not_staff, release NEVER called", async () => {
    const { stores, release } = makeStores(null);

    const result = await forceReleaseLease(stores, {
      actorUserId: "ghost-1",
      targetUserId: "target-1",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(release).not.toHaveBeenCalled();
  });

  it("idempotency: admin releasing a user with no lease row → still ok:true", async () => {
    // The fake release() resolves fine even though "no lease row" would be a
    // no-op deleteMany under the real Prisma-backed store (see leaseStore.release
    // in video-protect/stores.ts) — forceReleaseLease never inspects a return
    // value from release(), so this is indistinguishable from the happy path.
    const { stores, release } = makeStores("admin");

    const result = await forceReleaseLease(stores, {
      actorUserId: "admin-1",
      targetUserId: "user-with-no-lease",
    });

    expect(result).toEqual({ ok: true });
    expect(release).toHaveBeenCalledWith("user-with-no-lease");
  });
});
