import { beforeEach, describe, expect, it, vi } from "vitest";

// content-nodes.ts is a "use server" file: sessionGuard() runs first, and
// when it fails every action must short-circuit to { ok: false, reason:
// "unauthorized" } WITHOUT touching any store method (no role lookup, no
// ownership probe, no write). content-node-core.test.ts never exercises this
// branch (the core itself never returns "unauthorized" — only this wrapper's
// sessionGuard check does), so this file is the sole proof of that invariant.
vi.mock("server-only", () => ({}));

const {
  sessionGuardMock,
  getUserRole,
  isCourseTaughtBy,
  findNode,
  listSiblings,
  createNode,
  renameNode,
  deleteNode,
  reorderSwap,
  listDescendantVideoGuids,
  deleteVideoMock,
} = vi.hoisted(() => ({
  sessionGuardMock: vi.fn(),
  getUserRole: vi.fn(),
  isCourseTaughtBy: vi.fn(),
  findNode: vi.fn(),
  listSiblings: vi.fn(),
  createNode: vi.fn(),
  renameNode: vi.fn(),
  deleteNode: vi.fn(),
  reorderSwap: vi.fn(),
  listDescendantVideoGuids: vi.fn(),
  deleteVideoMock: vi.fn(),
}));

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: sessionGuardMock,
}));

vi.mock("./stores", () => ({
  roleStore: { getUserRole },
  courseStore: { isCourseTaughtBy },
  nodeStore: {
    findNode,
    listSiblings,
    createNode,
    renameNode,
    deleteNode,
    reorderSwap,
    listDescendantVideoGuids,
  },
}));

vi.mock("./bunny-stream", () => ({
  deleteVideo: deleteVideoMock,
}));

import {
  createSectionAction,
  createLessonAction,
  renameNodeAction,
  deleteNodeAction,
  reorderNodeAction,
} from "./content-nodes";

const storeMocks = [
  getUserRole,
  isCourseTaughtBy,
  findNode,
  listSiblings,
  createNode,
  renameNode,
  deleteNode,
  reorderSwap,
  listDescendantVideoGuids,
];

function expectNoStoreCalls() {
  for (const mock of storeMocks) {
    expect(mock).not.toHaveBeenCalled();
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionGuardMock.mockResolvedValue({ ok: false, status: 401 });
  deleteVideoMock.mockResolvedValue({ ok: true });
});

describe("content-node actions — unauthorized branch", () => {
  it("createSectionAction returns unauthorized and touches no store", async () => {
    const result = await createSectionAction({ courseId: "c1", title: "X" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoStoreCalls();
  });

  it("createLessonAction returns unauthorized and touches no store", async () => {
    const result = await createLessonAction({ sectionId: "s1", title: "X" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoStoreCalls();
  });

  it("renameNodeAction returns unauthorized and touches no store", async () => {
    const result = await renameNodeAction({ nodeId: "n1", title: "X" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoStoreCalls();
  });

  it("deleteNodeAction returns unauthorized and touches no store", async () => {
    const result = await deleteNodeAction({ nodeId: "n1" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoStoreCalls();
    expect(deleteVideoMock).not.toHaveBeenCalled();
  });

  it("reorderNodeAction returns unauthorized and touches no store", async () => {
    const result = await reorderNodeAction({ nodeId: "n1", direction: "up" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoStoreCalls();
  });
});

// T3 (PR-3B): deleteNodeAction also best-effort cleans up the deleted node's
// Bunny video(s). The pure `deleteNode` core stays untouched (no Bunny calls
// inside it) — all cleanup wiring lives in this thin wrapper, so this file is
// the sole proof of both the security invariant (non-owner -> zero Bunny
// calls) and the best-effort behavior (a Bunny failure never fails the
// delete).
describe("deleteNodeAction — Bunny cleanup", () => {
  function mockOwnerHappyPath() {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "u1" } });
    getUserRole.mockResolvedValue("teacher");
    findNode.mockResolvedValue({ id: "n1", courseId: "c1", parentId: "s1", type: "lesson" });
    isCourseTaughtBy.mockResolvedValue(true);
    deleteNode.mockResolvedValue(undefined);
  }

  it("owner happy path: deletes Bunny videos for every returned guid, enumerated before the cascade delete", async () => {
    mockOwnerHappyPath();
    listDescendantVideoGuids.mockResolvedValue(["guid-1", "guid-2"]);

    const result = await deleteNodeAction({ nodeId: "n1" });

    expect(result).toEqual({ ok: true });
    expect(deleteVideoMock).toHaveBeenCalledWith("guid-1");
    expect(deleteVideoMock).toHaveBeenCalledWith("guid-2");
    expect(listDescendantVideoGuids.mock.invocationCallOrder[0]).toBeLessThan(
      deleteNode.mock.invocationCallOrder[0],
    );
  });

  it("SECURITY: non-owner delete triggers zero Bunny calls", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "u1" } });
    getUserRole.mockResolvedValue("teacher");
    findNode.mockResolvedValue({ id: "n1", courseId: "c1", parentId: "s1", type: "lesson" });
    isCourseTaughtBy.mockResolvedValue(false);
    listDescendantVideoGuids.mockResolvedValue(["guid-1"]);

    const result = await deleteNodeAction({ nodeId: "n1" });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(deleteVideoMock).not.toHaveBeenCalled();
    expect(deleteNode).not.toHaveBeenCalled();
  });

  it("best-effort: a rejected deleteVideo never fails the delete", async () => {
    mockOwnerHappyPath();
    listDescendantVideoGuids.mockResolvedValue(["guid-1"]);
    deleteVideoMock.mockRejectedValue(new Error("bunny down"));

    const result = await deleteNodeAction({ nodeId: "n1" });

    expect(result).toEqual({ ok: true });
  });

  it("no videos: deleteVideo is never called", async () => {
    mockOwnerHappyPath();
    listDescendantVideoGuids.mockResolvedValue([]);

    const result = await deleteNodeAction({ nodeId: "n1" });

    expect(result).toEqual({ ok: true });
    expect(deleteVideoMock).not.toHaveBeenCalled();
  });
});
