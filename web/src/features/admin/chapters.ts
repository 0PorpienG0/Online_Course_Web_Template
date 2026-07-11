"use server";

// Chapter creation tool PR-A (T3) — createChapterAction / updateChapterTitleAction
// / moveChapterAction / deleteChapterAction server actions.
//
// Thin glue layer: wires sessionGuard + the Prisma-backed admin stores to the
// pure core functions in chapter-core.ts — all the testable branching logic
// lives there. Mirrors src/features/admin/content-nodes.ts.
//
// Security invariants:
//   - sessionGuard() runs first — the pure core is never called at all if the
//     caller has no valid session (proven by chapters.test.ts).
//   - actorUserId always comes from the session (guard.user.id), never from
//     client input — even if the client smuggles an `actorUserId` field, the
//     explicit field list below never reads it (proven by chapters.test.ts).
//   - Every core function resolves the actor's role fresh from Prisma (Arch-1)
//     and authorizes BEFORE any write (proven by chapter-core.test.ts).

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, courseStore, chapterStore, lessonLookupStore } from "./stores";
import {
  createChapter,
  updateChapterTitle,
  moveChapter,
  deleteChapter,
  type CreateChapterResult,
  type ChapterMutationResult,
} from "./chapter-core";

// The core expects the lesson lookup under the key `lessonStore`, so wire
// lessonLookupStore there.
const stores = { roleStore, courseStore, lessonStore: lessonLookupStore, chapterStore };

export async function createChapterAction(input: {
  lessonId: string;
  startSeconds: number;
  title: string;
}): Promise<CreateChapterResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return createChapter(stores, {
    actorUserId: guard.user.id,
    lessonId: input.lessonId,
    startSeconds: input.startSeconds,
    title: input.title,
  });
}

export async function updateChapterTitleAction(input: {
  chapterId: string;
  title: string;
}): Promise<ChapterMutationResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return updateChapterTitle(stores, {
    actorUserId: guard.user.id,
    chapterId: input.chapterId,
    title: input.title,
  });
}

export async function moveChapterAction(input: {
  chapterId: string;
  startSeconds: number;
}): Promise<ChapterMutationResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return moveChapter(stores, {
    actorUserId: guard.user.id,
    chapterId: input.chapterId,
    startSeconds: input.startSeconds,
  });
}

export async function deleteChapterAction(input: {
  chapterId: string;
}): Promise<ChapterMutationResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return deleteChapter(stores, {
    actorUserId: guard.user.id,
    chapterId: input.chapterId,
  });
}
