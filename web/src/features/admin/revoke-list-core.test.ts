import { describe, it, expect, vi } from "vitest";
import { listEnrollmentsForUser } from "./revoke-list-core";
import type { RevokeListStores } from "./revoke-list-core";
import type { EnrolledCourseRow, Role } from "./types";

// A2 (LOCKED): listEnrollmentsForUser scopes by the ACTOR's authoritative
// role — admin sees ALL of the target user's enrollments, teacher sees ONLY
// enrollments in courses they own (filtered in SQL, never over-fetched),
// student/null see [] with NO store call at all (defense-in-depth; the
// /admin layout already bounces non-staff before this ever runs).

const ALL_ROWS: EnrolledCourseRow[] = [
  { courseId: "course-1", courseTitle: "Course One", expiresAt: null },
];
const OWNED_ROWS: EnrolledCourseRow[] = [
  { courseId: "course-2", courseTitle: "Course Two", expiresAt: null },
];

function makeStores(role: Role | null): {
  stores: RevokeListStores;
  listAllForUser: ReturnType<typeof vi.fn>;
  listOwnedForUser: ReturnType<typeof vi.fn>;
} {
  const listAllForUser = vi.fn(async () => ALL_ROWS);
  const listOwnedForUser = vi.fn(async () => OWNED_ROWS);

  const stores: RevokeListStores = {
    roleStore: {
      async getUserRole() {
        return role;
      },
    },
    enrollmentListStore: {
      listAllForUser,
      listOwnedForUser,
    },
  };

  return { stores, listAllForUser, listOwnedForUser };
}

const input = { actorUserId: "actor-1", targetUserId: "target-1" };

describe("listEnrollmentsForUser", () => {
  it("admin actor → returns listAllForUser(targetUserId), listOwnedForUser never called", async () => {
    const { stores, listAllForUser, listOwnedForUser } = makeStores("admin");
    const result = await listEnrollmentsForUser(stores, input);
    expect(result).toEqual(ALL_ROWS);
    expect(listAllForUser).toHaveBeenCalledTimes(1);
    expect(listAllForUser).toHaveBeenCalledWith("target-1");
    expect(listOwnedForUser).not.toHaveBeenCalled();
  });

  it("teacher actor → returns listOwnedForUser(targetUserId, actorUserId), listAllForUser never called", async () => {
    const { stores, listAllForUser, listOwnedForUser } = makeStores("teacher");
    const result = await listEnrollmentsForUser(stores, input);
    expect(result).toEqual(OWNED_ROWS);
    expect(listOwnedForUser).toHaveBeenCalledTimes(1);
    expect(listOwnedForUser).toHaveBeenCalledWith("target-1", "actor-1");
    expect(listAllForUser).not.toHaveBeenCalled();
  });

  it("student actor → returns [], neither store method called", async () => {
    const { stores, listAllForUser, listOwnedForUser } = makeStores("student");
    const result = await listEnrollmentsForUser(stores, input);
    expect(result).toEqual([]);
    expect(listAllForUser).not.toHaveBeenCalled();
    expect(listOwnedForUser).not.toHaveBeenCalled();
  });

  it("null role → returns [], neither store method called", async () => {
    const { stores, listAllForUser, listOwnedForUser } = makeStores(null);
    const result = await listEnrollmentsForUser(stores, input);
    expect(result).toEqual([]);
    expect(listAllForUser).not.toHaveBeenCalled();
    expect(listOwnedForUser).not.toHaveBeenCalled();
  });
});
