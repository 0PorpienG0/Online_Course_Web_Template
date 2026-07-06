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
}));

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: sessionGuardMock,
}));

vi.mock("./stores", () => ({
  roleStore: { getUserRole },
  courseStore: { isCourseTaughtBy },
  nodeStore: { findNode, listSiblings, createNode, renameNode, deleteNode, reorderSwap },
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
];

function expectNoStoreCalls() {
  for (const mock of storeMocks) {
    expect(mock).not.toHaveBeenCalled();
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionGuardMock.mockResolvedValue({ ok: false, status: 401 });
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
  });

  it("reorderNodeAction returns unauthorized and touches no store", async () => {
    const result = await reorderNodeAction({ nodeId: "n1", direction: "up" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoStoreCalls();
  });
});
