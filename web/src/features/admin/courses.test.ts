import { beforeEach, describe, expect, it, vi } from "vitest";

// courses.ts is a "use server" file: sessionGuard() runs first, and when it
// fails deleteCourseAction must short-circuit to { ok: false, reason:
// "unauthorized" } WITHOUT touching any store method (no role lookup, no
// findById, no guid enumeration, no Bunny call). delete-course-core.test.ts
// never exercises this branch (the core itself never returns
// "unauthorized" — only this wrapper's sessionGuard check does), so this
// file is the sole proof of that invariant, mirroring content-nodes.test.ts.
vi.mock("server-only", () => ({}));

const { sessionGuardMock, getUserRole, findById, deleteCourseStore, listCourseVideoGuids, deleteVideoMock } =
  vi.hoisted(() => ({
    sessionGuardMock: vi.fn(),
    getUserRole: vi.fn(),
    findById: vi.fn(),
    deleteCourseStore: vi.fn(),
    listCourseVideoGuids: vi.fn(),
    deleteVideoMock: vi.fn(),
  }));

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: sessionGuardMock,
}));

vi.mock("./stores", () => ({
  roleStore: { getUserRole },
  courseStore: { findById, deleteCourse: deleteCourseStore },
  nodeStore: { listCourseVideoGuids },
}));

vi.mock("./bunny-stream", () => ({
  deleteVideo: deleteVideoMock,
}));

import { deleteCourseAction } from "./courses";

const storeMocks = [getUserRole, findById, deleteCourseStore, listCourseVideoGuids];

function expectNoStoreCalls() {
  for (const mock of storeMocks) {
    expect(mock).not.toHaveBeenCalled();
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  deleteVideoMock.mockResolvedValue({ ok: true });
});

describe("deleteCourseAction — unauthorized branch", () => {
  it("returns unauthorized and touches no store", async () => {
    sessionGuardMock.mockResolvedValue({ ok: false, status: 401 });

    const result = await deleteCourseAction({ courseId: "c1", confirmationTitle: "X" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoStoreCalls();
    expect(deleteVideoMock).not.toHaveBeenCalled();
  });
});

// T4 (PR-3B): deleteCourseAction also best-effort cleans up every Bunny video
// under the whole course. The pure `deleteCourse` core stays untouched (no
// Bunny calls inside it) — all cleanup wiring lives in this thin wrapper, so
// this file is the sole proof of both the security invariant (non-owner /
// confirmation-mismatch -> zero Bunny calls) and the best-effort behavior (a
// Bunny failure never fails the delete). Mirrors content-nodes.test.ts's
// deleteNodeAction — Bunny cleanup describe block.
describe("deleteCourseAction — Bunny cleanup", () => {
  function mockOwnerHappyPath() {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "u1" } });
    getUserRole.mockResolvedValue("teacher");
    findById.mockResolvedValue({ id: "c1", title: "My Course", teacherId: "u1" });
    deleteCourseStore.mockResolvedValue(undefined);
  }

  it("owner happy path: deletes Bunny videos for every returned guid, enumerated before the cascade delete", async () => {
    mockOwnerHappyPath();
    listCourseVideoGuids.mockResolvedValue(["g1", "g2"]);

    const result = await deleteCourseAction({ courseId: "c1", confirmationTitle: "My Course" });

    expect(result).toEqual({ ok: true });
    expect(deleteVideoMock).toHaveBeenCalledWith("g1");
    expect(deleteVideoMock).toHaveBeenCalledWith("g2");
    expect(listCourseVideoGuids.mock.invocationCallOrder[0]).toBeLessThan(
      deleteCourseStore.mock.invocationCallOrder[0],
    );
  });

  it("SECURITY: non-owner delete triggers zero Bunny calls", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "u1" } });
    getUserRole.mockResolvedValue("teacher");
    findById.mockResolvedValue({ id: "c1", title: "My Course", teacherId: "someone-else" });
    listCourseVideoGuids.mockResolvedValue(["g1"]);

    const result = await deleteCourseAction({ courseId: "c1", confirmationTitle: "My Course" });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(deleteVideoMock).not.toHaveBeenCalled();
    expect(deleteCourseStore).not.toHaveBeenCalled();
  });

  it("SECURITY: confirmation mismatch triggers zero Bunny calls", async () => {
    mockOwnerHappyPath();
    listCourseVideoGuids.mockResolvedValue(["g1"]);

    const result = await deleteCourseAction({ courseId: "c1", confirmationTitle: "wrong" });

    expect(result).toEqual({ ok: false, reason: "confirmation_mismatch" });
    expect(deleteVideoMock).not.toHaveBeenCalled();
    expect(deleteCourseStore).not.toHaveBeenCalled();
  });

  it("best-effort: a rejected deleteVideo never fails the delete", async () => {
    mockOwnerHappyPath();
    listCourseVideoGuids.mockResolvedValue(["g1"]);
    deleteVideoMock.mockRejectedValue(new Error("bunny down"));

    const result = await deleteCourseAction({ courseId: "c1", confirmationTitle: "My Course" });

    expect(result).toEqual({ ok: true });
  });

  it("no videos: deleteVideo is never called", async () => {
    mockOwnerHappyPath();
    listCourseVideoGuids.mockResolvedValue([]);

    const result = await deleteCourseAction({ courseId: "c1", confirmationTitle: "My Course" });

    expect(result).toEqual({ ok: true });
    expect(deleteVideoMock).not.toHaveBeenCalled();
  });
});
