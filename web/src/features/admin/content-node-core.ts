// T5-core: pure admin course-tree authoring (sections + lessons). No Prisma,
// no "server-only" — mirrors create-course-core.ts / update-course-core.ts's
// gate order:
//   1. Validate input — zero store calls on failure (not even getUserRole).
//   2. Resolve the actor's authoritative role fresh (Arch-1: from Prisma via
//      RoleStore, never a client-supplied/session role).
//   3. Resolve ownsCourse. For createSection this is a direct
//      isCourseTaughtBy(courseId, actor) probe (there's no existing row to
//      fetch yet). For createLesson/renameNode/deleteNode/reorderNode, the
//      target node is fetched first (findNode) — this doubles as both the
//      existence check (createLesson's "invalid_parent" / the others'
//      "not_found") AND the source of the courseId used for the ownership
//      probe.
//   4. authorizeAdminAction({action:"manageCourse", role, ownsCourse}) —
//      refuse BEFORE any write.
//   5. Write. Create ops assign `order` via nextOrder(listSiblings(...))
//      (CQ2: never the schema default 0). reorderNode computes the swap via
//      reorder-core.ts's swap() and is a no-op (zero reorderSwap calls) when
//      the move has nowhere to go.
//
// 2-level tree invariant (locked): sections are type:"container" with
// parentId:null; lessons are type:"lesson" with parentId:<container id>.
// createLesson enforces this by rejecting a missing or non-container parent
// (invalid_parent) — the renderer would otherwise silently drop anything
// deeper, so this core function is where the invariant is actually enforced.

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import { nextOrder, swap } from "./reorder-core";
import type {
  ContentNodeStore,
  CourseOwnershipStore,
  RoleStore,
  NodePublishStore,
  CoursePublishStore,
} from "./types";

export interface ContentNodeCoreStores {
  roleStore: RoleStore;
  courseStore: CourseOwnershipStore;
  nodeStore: ContentNodeStore;
}

/**
 * "unauthorized" is only ever produced by the "use server" wrapper's
 * session-guard failure case — these core functions never return it (same
 * convention as CreateCourseReason / UpdateCourseReason).
 */
export type ContentNodeReason =
  | AdminAuthzReason
  | "unauthorized"
  | "invalid_input"
  | "not_found"
  | "invalid_parent";

export type CreateNodeResult =
  | { ok: false; reason: ContentNodeReason }
  | { ok: true; nodeId: string };

export type NodeMutationResult = { ok: false; reason: ContentNodeReason } | { ok: true };

export interface CreateSectionInput {
  actorUserId: string;
  courseId: string;
  title: string;
}

export async function createSection(
  stores: ContentNodeCoreStores,
  input: CreateSectionInput,
): Promise<CreateNodeResult> {
  const title = input.title.trim();
  const courseId = input.courseId.trim();

  // 1. Validate — zero store calls on failure.
  if (title.length === 0 || courseId.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Ownership — a section has no existing row to fetch, so probe directly.
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(courseId, input.actorUserId);

  // 4. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Write — order = max(sibling order)+1 (CQ2), never the schema default.
  // KNOWN (F1, deferred to PR-3): this listSiblings-then-createNode is an
  // un-transactioned read-then-write. Two near-simultaneous adds under the
  // SAME parent can both read the same max order and write duplicate `order`
  // values. The residual symptom is a nondeterministic display sort, but the
  // worst face of it is a *dead reorder button*: reorder-core's swap() returns
  // a.order === b.order for the tied pair, so reorderSwap writes both rows the
  // same value → up/down never moves them (undo = delete + re-add). Admin-only,
  // no data loss/security impact, no prod data yet — see the PR-2 handoff /
  // memory admin-course-tree-pr2-build.md. PR-3 fix touches locked CQ2, so it
  // needs a fresh grill.
  const siblings = await stores.nodeStore.listSiblings(courseId, null);
  const order = nextOrder(siblings);
  const created = await stores.nodeStore.createNode({
    courseId,
    parentId: null,
    type: "container",
    title,
    order,
  });
  return { ok: true, nodeId: created.id };
}

export interface CreateLessonInput {
  actorUserId: string;
  sectionId: string;
  title: string;
}

export async function createLesson(
  stores: ContentNodeCoreStores,
  input: CreateLessonInput,
): Promise<CreateNodeResult> {
  const title = input.title.trim();
  const sectionId = input.sectionId.trim();

  // 1. Validate — zero store calls on failure.
  if (title.length === 0 || sectionId.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the parent section — enforces the 2-level-tree invariant AND
  //    doubles as the source of courseId for the ownership probe.
  const section = await stores.nodeStore.findNode(sectionId);
  if (section === null || section.type !== "container") {
    return { ok: false, reason: "invalid_parent" };
  }
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(section.courseId, input.actorUserId);

  // 4. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Write — order = max(sibling order)+1 (CQ2). PR-2 lessons are
  //    title-only (A1): bunnyVideoId is always null here.
  // KNOWN (F1, deferred to PR-3): same un-transactioned read-then-write order
  // race as createSection above — see that seam's note.
  const siblings = await stores.nodeStore.listSiblings(section.courseId, sectionId);
  const order = nextOrder(siblings);
  const created = await stores.nodeStore.createNode({
    courseId: section.courseId,
    parentId: sectionId,
    type: "lesson",
    title,
    order,
    bunnyVideoId: null,
  });
  return { ok: true, nodeId: created.id };
}

export interface RenameNodeInput {
  actorUserId: string;
  nodeId: string;
  title: string;
}

export async function renameNode(
  stores: ContentNodeCoreStores,
  input: RenameNodeInput,
): Promise<NodeMutationResult> {
  const title = input.title.trim();
  const nodeId = input.nodeId.trim();

  // 1. Validate — zero store calls on failure.
  if (title.length === 0 || nodeId.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the node — resolves ownsCourse AND doubles as the existence check.
  const node = await stores.nodeStore.findNode(nodeId);
  if (node === null) {
    return { ok: false, reason: "not_found" };
  }
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(node.courseId, input.actorUserId);

  // 4. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Write.
  await stores.nodeStore.renameNode(nodeId, title);
  return { ok: true };
}

export interface DeleteNodeInput {
  actorUserId: string;
  nodeId: string;
}

export async function deleteNode(
  stores: ContentNodeCoreStores,
  input: DeleteNodeInput,
): Promise<NodeMutationResult> {
  const nodeId = input.nodeId.trim();

  // 1. Validate — zero store calls on failure.
  if (nodeId.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the node — resolves ownsCourse AND doubles as the existence check.
  const node = await stores.nodeStore.findNode(nodeId);
  if (node === null) {
    return { ok: false, reason: "not_found" };
  }
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(node.courseId, input.actorUserId);

  // 4. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Delete. Works for both sections and lessons (D13: no type-to-confirm
  //    here — that's only for whole-course delete). The DB cascade
  //    (ContentNode parent -> children, onDelete: Cascade) wipes a section's
  //    lessons for free.
  await stores.nodeStore.deleteNode(nodeId);
  return { ok: true };
}

export interface ReorderNodeInput {
  actorUserId: string;
  nodeId: string;
  direction: "up" | "down";
}

function isValidDirection(value: unknown): value is "up" | "down" {
  return value === "up" || value === "down";
}

export async function reorderNode(
  stores: ContentNodeCoreStores,
  input: ReorderNodeInput,
): Promise<NodeMutationResult> {
  const nodeId = input.nodeId.trim();

  // 1. Validate — zero store calls on failure.
  if (nodeId.length === 0 || !isValidDirection(input.direction)) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the node — resolves ownsCourse AND doubles as the existence check.
  const node = await stores.nodeStore.findNode(nodeId);
  if (node === null) {
    return { ok: false, reason: "not_found" };
  }
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(node.courseId, input.actorUserId);

  // 4. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Compute the swap against this node's actual siblings (same course +
  //    same parentId) and apply it, or no-op (zero reorderSwap calls) when
  //    the move has nowhere to go.
  const siblings = await stores.nodeStore.listSiblings(node.courseId, node.parentId);
  const pair = swap(siblings, nodeId, input.direction);
  if (pair === null) {
    return { ok: true };
  }
  await stores.nodeStore.reorderSwap(pair.a, pair.b);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// F11 — publish/draft toggle. Same gate order as renameNode (fetch the node
// first — existence check + ownsCourse source — then authorize BEFORE any
// write) for setLessonPublished; same direct-ownership-probe shape as
// createSection (no existing row needs to be fetched — the course row IS the
// thing being probed) for setCoursePublished.
// ---------------------------------------------------------------------------

export interface SetLessonPublishedInput {
  actorUserId: string;
  lessonId: string;
  published: boolean;
}

export async function setLessonPublished(
  stores: {
    roleStore: RoleStore;
    courseStore: CourseOwnershipStore;
    nodeStore: Pick<ContentNodeStore, "findNode"> & NodePublishStore;
  },
  input: SetLessonPublishedInput,
): Promise<NodeMutationResult> {
  const lessonId = input.lessonId.trim();

  // 1. Validate — zero store calls on failure.
  if (lessonId.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the node — resolves ownsCourse AND doubles as the existence check.
  const node = await stores.nodeStore.findNode(lessonId);
  if (node === null) {
    return { ok: false, reason: "not_found" };
  }
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(node.courseId, input.actorUserId);

  // 4. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Write.
  await stores.nodeStore.setNodePublished(lessonId, input.published);
  return { ok: true };
}

export interface SetCoursePublishedInput {
  actorUserId: string;
  courseId: string;
  published: boolean;
}

export async function setCoursePublished(
  stores: {
    roleStore: RoleStore;
    courseStore: CourseOwnershipStore & CoursePublishStore;
  },
  input: SetCoursePublishedInput,
): Promise<NodeMutationResult> {
  const courseId = input.courseId.trim();

  // 1. Validate — zero store calls on failure.
  if (courseId.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Ownership — the course itself has no separate "node" to fetch, so
  //    probe directly (same shape as createSection's ownsCourse resolution).
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(courseId, input.actorUserId);

  // 4. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Write.
  await stores.courseStore.setCoursePublished(courseId, input.published);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// T5-ui — admin editor tree read shape. Pure data shape only (no Prisma, no
// "server-only"), mirroring player/outline-core.ts's CourseOutline split: the
// server-only loader (course-tree.ts) and the client CourseTreeEditor both
// import this shape so neither has to redeclare it. Deliberately structure-
// only — no per-user progress here, unlike CourseOutline, which is enrolled-
// student-facing and nests LessonProgress per viewer.
// ---------------------------------------------------------------------------

export interface AdminLessonRow {
  id: string;
  title: string;
  order: number;
  bunnyVideoId: string | null;
  bunnyStatus: string | null;
  durationSeconds: number | null;
  /** F11 — publish/draft. New lessons are born published (Prisma default true). */
  published: boolean;
}

export interface AdminSectionRow {
  id: string;
  title: string;
  order: number;
  lessons: AdminLessonRow[]; // sorted by `order` ascending
}

export interface AdminCourseTree {
  sections: AdminSectionRow[]; // sorted by `order` ascending
}
