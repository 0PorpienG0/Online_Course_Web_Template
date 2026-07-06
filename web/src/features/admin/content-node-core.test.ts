import { describe, it, expect } from "vitest";
import {
  createSection,
  createLesson,
  renameNode,
  deleteNode,
  reorderNode,
} from "./content-node-core";
import type { ContentNodeCoreStores } from "./content-node-core";
import type { ContentNodeStore, NodeRow, Role, SiblingRow, CreateNodeData } from "./types";

// T5-core: pure admin course-tree authoring (sections + lessons). Mirrors
// create-course-core / update-course-core's gate order: validate (zero store
// calls on failure) -> resolve role fresh -> resolve ownsCourse (fetch the
// node/section, which doubles as the existence/invariant check) -> authorize
// manageCourse BEFORE any write -> write.

function makeStores(opts: {
  role?: Role | null;
  nodes?: Record<string, NodeRow | undefined>;
  siblings?: Record<string, SiblingRow[]>; // key: `${courseId}:${parentId ?? "root"}`
  ownedCourseIds?: string[];
}): {
  stores: ContentNodeCoreStores;
  roleCalls: { count: number };
  createNodeCalls: CreateNodeData[];
  renameNodeCalls: Array<{ nodeId: string; title: string }>;
  deleteNodeCalls: string[];
  reorderSwapCalls: Array<{ a: { id: string; order: number }; b: { id: string; order: number } }>;
  isCourseTaughtByCalls: Array<{ courseId: string; userId: string }>;
} {
  const roleCalls = { count: 0 };
  const createNodeCalls: CreateNodeData[] = [];
  const renameNodeCalls: Array<{ nodeId: string; title: string }> = [];
  const deleteNodeCalls: string[] = [];
  const reorderSwapCalls: Array<{ a: { id: string; order: number }; b: { id: string; order: number } }> = [];
  const isCourseTaughtByCalls: Array<{ courseId: string; userId: string }> = [];

  const nodeStore: ContentNodeStore = {
    async findNode(nodeId: string) {
      return opts.nodes?.[nodeId] ?? null;
    },
    async listSiblings(courseId: string, parentId: string | null) {
      const key = `${courseId}:${parentId ?? "root"}`;
      return opts.siblings?.[key] ?? [];
    },
    async createNode(data: CreateNodeData) {
      createNodeCalls.push(data);
      return { id: "new-node-1" };
    },
    async renameNode(nodeId: string, title: string) {
      renameNodeCalls.push({ nodeId, title });
    },
    async deleteNode(nodeId: string) {
      deleteNodeCalls.push(nodeId);
    },
    async reorderSwap(a, b) {
      reorderSwapCalls.push({ a, b });
    },
  };

  const stores: ContentNodeCoreStores = {
    roleStore: {
      async getUserRole() {
        roleCalls.count++;
        return opts.role ?? null;
      },
    },
    courseStore: {
      async isCourseTaughtBy(courseId: string, userId: string) {
        isCourseTaughtByCalls.push({ courseId, userId });
        return (opts.ownedCourseIds ?? []).includes(courseId);
      },
    },
    nodeStore,
  };

  return {
    stores,
    roleCalls,
    createNodeCalls,
    renameNodeCalls,
    deleteNodeCalls,
    reorderSwapCalls,
    isCourseTaughtByCalls,
  };
}

const section1: NodeRow = { id: "section-1", courseId: "course-1", parentId: null, type: "container" };
const lesson1: NodeRow = { id: "lesson-1", courseId: "course-1", parentId: "section-1", type: "lesson" };

describe("createSection", () => {
  it("owner teacher -> ok:true, createNode called once with order = max(sibling order)+1", async () => {
    const { stores, createNodeCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      siblings: { "course-1:root": [{ id: "s0", order: 1 }, { id: "s1", order: 2 }] },
    });

    const result = await createSection(stores, {
      actorUserId: "teacher-1",
      courseId: "course-1",
      title: "Getting Started",
    });

    expect(result).toEqual({ ok: true, nodeId: "new-node-1" });
    expect(createNodeCalls).toHaveLength(1);
    expect(createNodeCalls[0]).toMatchObject({
      courseId: "course-1",
      parentId: null,
      type: "container",
      title: "Getting Started",
      order: 3,
    });
  });

  it("empty siblings -> order 1", async () => {
    const { stores, createNodeCalls } = makeStores({
      role: "admin",
      siblings: {},
    });

    const result = await createSection(stores, {
      actorUserId: "admin-1",
      courseId: "course-1",
      title: "First Section",
    });

    expect(result.ok).toBe(true);
    expect(createNodeCalls[0].order).toBe(1);
  });

  it("empty title -> invalid_input, zero store calls (not even getUserRole)", async () => {
    const { stores, roleCalls, createNodeCalls } = makeStores({ role: "admin" });

    const result = await createSection(stores, {
      actorUserId: "admin-1",
      courseId: "course-1",
      title: "   ",
    });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createNodeCalls).toHaveLength(0);
  });

  it("non-owner teacher -> not_owner, zero createNode calls", async () => {
    const { stores, createNodeCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: [],
    });

    const result = await createSection(stores, {
      actorUserId: "teacher-1",
      courseId: "course-1",
      title: "Getting Started",
    });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(createNodeCalls).toHaveLength(0);
  });

  it("student -> not_staff, zero createNode calls", async () => {
    const { stores, createNodeCalls } = makeStores({ role: "student" });

    const result = await createSection(stores, {
      actorUserId: "student-1",
      courseId: "course-1",
      title: "Getting Started",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(createNodeCalls).toHaveLength(0);
  });

  it("null role -> not_staff, zero createNode calls", async () => {
    const { stores, createNodeCalls } = makeStores({ role: null });

    const result = await createSection(stores, {
      actorUserId: "ghost",
      courseId: "course-1",
      title: "Getting Started",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(createNodeCalls).toHaveLength(0);
  });
});

describe("createLesson", () => {
  it("owner teacher, valid section -> ok:true, createNode called with parentId=sectionId, type=lesson, bunnyVideoId=null", async () => {
    const { stores, createNodeCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      nodes: { "section-1": section1 },
      siblings: { "course-1:section-1": [{ id: "l0", order: 1 }] },
    });

    const result = await createLesson(stores, {
      actorUserId: "teacher-1",
      sectionId: "section-1",
      title: "Lesson One",
    });

    expect(result).toEqual({ ok: true, nodeId: "new-node-1" });
    expect(createNodeCalls).toHaveLength(1);
    expect(createNodeCalls[0]).toMatchObject({
      courseId: "course-1",
      parentId: "section-1",
      type: "lesson",
      title: "Lesson One",
      order: 2,
      bunnyVideoId: null,
    });
  });

  it("missing section -> invalid_parent, zero createNode calls", async () => {
    const { stores, createNodeCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      nodes: {},
    });

    const result = await createLesson(stores, {
      actorUserId: "teacher-1",
      sectionId: "ghost-section",
      title: "Lesson One",
    });

    expect(result).toEqual({ ok: false, reason: "invalid_parent" });
    expect(createNodeCalls).toHaveLength(0);
  });

  it("parent is a lesson, not a container -> invalid_parent, zero createNode calls", async () => {
    const { stores, createNodeCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      nodes: { "lesson-1": lesson1 },
    });

    const result = await createLesson(stores, {
      actorUserId: "teacher-1",
      sectionId: "lesson-1",
      title: "Nested Lesson",
    });

    expect(result).toEqual({ ok: false, reason: "invalid_parent" });
    expect(createNodeCalls).toHaveLength(0);
  });

  it("empty title -> invalid_input, zero store calls (not even getUserRole)", async () => {
    const { stores, roleCalls, createNodeCalls } = makeStores({ role: "teacher" });

    const result = await createLesson(stores, {
      actorUserId: "teacher-1",
      sectionId: "section-1",
      title: "",
    });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createNodeCalls).toHaveLength(0);
  });

  it("non-owner teacher -> not_owner, zero createNode calls", async () => {
    const { stores, createNodeCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: [],
      nodes: { "section-1": section1 },
    });

    const result = await createLesson(stores, {
      actorUserId: "teacher-1",
      sectionId: "section-1",
      title: "Lesson One",
    });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(createNodeCalls).toHaveLength(0);
  });

  it("student -> not_staff, zero createNode calls", async () => {
    const { stores, createNodeCalls } = makeStores({
      role: "student",
      nodes: { "section-1": section1 },
    });

    const result = await createLesson(stores, {
      actorUserId: "student-1",
      sectionId: "section-1",
      title: "Lesson One",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(createNodeCalls).toHaveLength(0);
  });
});

describe("renameNode", () => {
  it("owner teacher -> ok:true, renameNode called once", async () => {
    const { stores, renameNodeCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      nodes: { "section-1": section1 },
    });

    const result = await renameNode(stores, {
      actorUserId: "teacher-1",
      nodeId: "section-1",
      title: "New Title",
    });

    expect(result).toEqual({ ok: true });
    expect(renameNodeCalls).toEqual([{ nodeId: "section-1", title: "New Title" }]);
  });

  it("empty title -> invalid_input, zero store calls (not even getUserRole)", async () => {
    const { stores, roleCalls, renameNodeCalls } = makeStores({ role: "teacher" });

    const result = await renameNode(stores, {
      actorUserId: "teacher-1",
      nodeId: "section-1",
      title: "   ",
    });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(renameNodeCalls).toHaveLength(0);
  });

  it("node not found -> not_found, zero renameNode calls", async () => {
    const { stores, renameNodeCalls } = makeStores({ role: "admin", nodes: {} });

    const result = await renameNode(stores, {
      actorUserId: "admin-1",
      nodeId: "ghost",
      title: "New Title",
    });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(renameNodeCalls).toHaveLength(0);
  });

  it("non-owner teacher -> not_owner, zero renameNode calls", async () => {
    const { stores, renameNodeCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: [],
      nodes: { "section-1": section1 },
    });

    const result = await renameNode(stores, {
      actorUserId: "teacher-1",
      nodeId: "section-1",
      title: "New Title",
    });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(renameNodeCalls).toHaveLength(0);
  });

  it("student -> not_staff, zero renameNode calls", async () => {
    const { stores, renameNodeCalls } = makeStores({
      role: "student",
      nodes: { "section-1": section1 },
    });

    const result = await renameNode(stores, {
      actorUserId: "student-1",
      nodeId: "section-1",
      title: "New Title",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(renameNodeCalls).toHaveLength(0);
  });
});

describe("deleteNode", () => {
  it("owner teacher -> ok:true, deleteNode called once (works for a lesson too)", async () => {
    const { stores, deleteNodeCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      nodes: { "lesson-1": lesson1 },
    });

    const result = await deleteNode(stores, { actorUserId: "teacher-1", nodeId: "lesson-1" });

    expect(result).toEqual({ ok: true });
    expect(deleteNodeCalls).toEqual(["lesson-1"]);
  });

  it("node not found -> not_found, zero deletes", async () => {
    const { stores, deleteNodeCalls } = makeStores({ role: "admin", nodes: {} });

    const result = await deleteNode(stores, { actorUserId: "admin-1", nodeId: "ghost" });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(deleteNodeCalls).toHaveLength(0);
  });

  it("non-owner teacher -> not_owner, zero deletes", async () => {
    const { stores, deleteNodeCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: [],
      nodes: { "section-1": section1 },
    });

    const result = await deleteNode(stores, { actorUserId: "teacher-1", nodeId: "section-1" });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(deleteNodeCalls).toHaveLength(0);
  });

  it("student -> not_staff, zero deletes", async () => {
    const { stores, deleteNodeCalls } = makeStores({
      role: "student",
      nodes: { "section-1": section1 },
    });

    const result = await deleteNode(stores, { actorUserId: "student-1", nodeId: "section-1" });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(deleteNodeCalls).toHaveLength(0);
  });
});

describe("reorderNode", () => {
  it("owner teacher, middle item up -> ok:true, reorderSwap called once with exchanged orders", async () => {
    const { stores, reorderSwapCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      nodes: { "section-2": { id: "section-2", courseId: "course-1", parentId: null, type: "container" } },
      siblings: {
        "course-1:root": [
          { id: "section-1", order: 1 },
          { id: "section-2", order: 2 },
          { id: "section-3", order: 3 },
        ],
      },
    });

    const result = await reorderNode(stores, {
      actorUserId: "teacher-1",
      nodeId: "section-2",
      direction: "up",
    });

    expect(result).toEqual({ ok: true });
    expect(reorderSwapCalls).toEqual([
      { a: { id: "section-2", order: 1 }, b: { id: "section-1", order: 2 } },
    ]);
  });

  it("end-of-list no-op (first item up) -> ok:true, zero reorderSwap calls", async () => {
    const { stores, reorderSwapCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      nodes: { "section-1": section1 },
      siblings: {
        "course-1:root": [
          { id: "section-1", order: 1 },
          { id: "section-2", order: 2 },
        ],
      },
    });

    const result = await reorderNode(stores, {
      actorUserId: "teacher-1",
      nodeId: "section-1",
      direction: "up",
    });

    expect(result).toEqual({ ok: true });
    expect(reorderSwapCalls).toHaveLength(0);
  });

  it("node not found -> not_found, zero reorderSwap calls", async () => {
    const { stores, reorderSwapCalls } = makeStores({ role: "admin", nodes: {} });

    const result = await reorderNode(stores, {
      actorUserId: "admin-1",
      nodeId: "ghost",
      direction: "down",
    });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(reorderSwapCalls).toHaveLength(0);
  });

  it("non-owner teacher -> not_owner, zero reorderSwap calls", async () => {
    const { stores, reorderSwapCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: [],
      nodes: { "section-1": section1 },
      siblings: { "course-1:root": [{ id: "section-1", order: 1 }, { id: "section-2", order: 2 }] },
    });

    const result = await reorderNode(stores, {
      actorUserId: "teacher-1",
      nodeId: "section-1",
      direction: "down",
    });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(reorderSwapCalls).toHaveLength(0);
  });

  it("student -> not_staff, zero reorderSwap calls", async () => {
    const { stores, reorderSwapCalls } = makeStores({
      role: "student",
      nodes: { "section-1": section1 },
    });

    const result = await reorderNode(stores, {
      actorUserId: "student-1",
      nodeId: "section-1",
      direction: "down",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(reorderSwapCalls).toHaveLength(0);
  });

  it("invalid direction -> invalid_input, zero store calls (not even getUserRole)", async () => {
    const { stores, roleCalls, reorderSwapCalls } = makeStores({ role: "admin" });

    const result = await reorderNode(stores, {
      actorUserId: "admin-1",
      nodeId: "section-1",
      // @ts-expect-error deliberately invalid for the test
      direction: "sideways",
    });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(reorderSwapCalls).toHaveLength(0);
  });

  it("reordering a lesson (child of a section) uses courseId+parentId from the node, not root siblings", async () => {
    const { stores, reorderSwapCalls } = makeStores({
      role: "admin",
      nodes: { "lesson-1": lesson1 },
      siblings: {
        "course-1:section-1": [
          { id: "lesson-1", order: 1 },
          { id: "lesson-2", order: 2 },
        ],
      },
    });

    const result = await reorderNode(stores, {
      actorUserId: "admin-1",
      nodeId: "lesson-1",
      direction: "down",
    });

    expect(result).toEqual({ ok: true });
    expect(reorderSwapCalls).toEqual([
      { a: { id: "lesson-1", order: 2 }, b: { id: "lesson-2", order: 1 } },
    ]);
  });
});
