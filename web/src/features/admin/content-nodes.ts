"use server";

// T5: createSectionAction / createLessonAction / renameNodeAction /
// deleteNodeAction / reorderNodeAction server actions.
//
// Thin glue layer: wires sessionGuard + the Prisma-backed admin stores to the
// pure core functions in content-node-core.ts — all the testable branching
// logic lives there. Mirrors src/features/admin/courses.ts.
//
// Security invariants:
//   - sessionGuard() runs first — no store access at all if the caller has no
//     valid session (proven by content-nodes.test.ts).
//   - Every core function resolves the actor's role fresh from Prisma
//     (Arch-1) and authorizes BEFORE any write (proven by
//     content-node-core.test.ts).
//   - actorUserId always comes from the session (guard.user.id), never from
//     client input (proven by content-node-core.test.ts).

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, courseStore, nodeStore } from "./stores";
import {
  createSection,
  createLesson,
  renameNode,
  deleteNode,
  reorderNode,
  type CreateNodeResult,
  type NodeMutationResult,
} from "./content-node-core";

const stores = { roleStore, courseStore, nodeStore };

export async function createSectionAction(input: {
  courseId: string;
  title: string;
}): Promise<CreateNodeResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return createSection(stores, {
    actorUserId: guard.user.id,
    courseId: input.courseId,
    title: input.title,
  });
}

export async function createLessonAction(input: {
  sectionId: string;
  title: string;
}): Promise<CreateNodeResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return createLesson(stores, {
    actorUserId: guard.user.id,
    sectionId: input.sectionId,
    title: input.title,
  });
}

export async function renameNodeAction(input: {
  nodeId: string;
  title: string;
}): Promise<NodeMutationResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return renameNode(stores, {
    actorUserId: guard.user.id,
    nodeId: input.nodeId,
    title: input.title,
  });
}

export async function deleteNodeAction(input: {
  nodeId: string;
}): Promise<NodeMutationResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return deleteNode(stores, {
    actorUserId: guard.user.id,
    nodeId: input.nodeId,
  });
}

export async function reorderNodeAction(input: {
  nodeId: string;
  direction: "up" | "down";
}): Promise<NodeMutationResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return reorderNode(stores, {
    actorUserId: guard.user.id,
    nodeId: input.nodeId,
    direction: input.direction,
  });
}
