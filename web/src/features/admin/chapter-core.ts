// Chapter creation tool PR-A — T1: pure in-video Chapter authoring core. No
// Prisma, no "server-only" — mirrors content-node-core.ts's gate order:
//   1. Validate input — zero store calls on failure.
//   2. Resolve the actor's authoritative role fresh (Arch-1: from Prisma via
//      RoleStore, never a client-supplied/session role).
//   3. Fetch the target row (lesson for create; chapter then its lesson for
//      update/move/delete) — doubles as both the existence check AND the
//      source of the courseId used for the ownership probe.
//   4. ER2: enforce the duration bound against the lesson's authoritative
//      durationSeconds (never a client-supplied duration). Skipped only when
//      durationSeconds is null (video not yet transcoded/duration unknown).
//   5. Resolve ownsCourse via courseStore.isCourseTaughtBy.
//   6. authorizeAdminAction({action:"manageCourse", role, ownsCourse}) —
//      refuse BEFORE any write.
//   7. Write. createChapter/moveChapter touch the
//      `@@unique([lessonId,startSeconds])` constraint (ER1): a P2002 there
//      means "another chapter already sits at that second" — translated to
//      "duplicate_second" rather than left as a raw throw. Any other error
//      rethrows unchanged.

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import { isUniqueViolation } from "./is-unique-violation";
import type { ChapterStore, LessonLookupStore, CourseOwnershipStore, RoleStore } from "./types";

export interface ChapterCoreStores {
  roleStore: RoleStore;
  courseStore: CourseOwnershipStore;
  lessonStore: LessonLookupStore;
  chapterStore: ChapterStore;
}

/**
 * "unauthorized" is only ever produced by the "use server" wrapper's
 * session-guard failure case — these core functions never return it (same
 * convention as ContentNodeReason).
 */
export type ChapterReason =
  | AdminAuthzReason
  | "unauthorized"
  | "not_found"
  | "empty_title"
  | "title_too_long"
  | "out_of_range"
  | "duplicate_second";

export type CreateChapterResult =
  | { ok: false; reason: ChapterReason }
  | { ok: true; chapterId: string };

export type ChapterMutationResult = { ok: false; reason: ChapterReason } | { ok: true };

/** D10: titles trimmed, required, capped at 100 chars. */
const TITLE_MAX = 100;

function validateTitle(rawTitle: string): { title: string } | { reason: "empty_title" | "title_too_long" } {
  const title = rawTitle.trim();
  if (title.length === 0) {
    return { reason: "empty_title" };
  }
  if (title.length > TITLE_MAX) {
    return { reason: "title_too_long" };
  }
  return { title };
}

function isValidStartSeconds(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

export interface CreateChapterInput {
  actorUserId: string;
  lessonId: string;
  startSeconds: number;
  title: string;
}

export async function createChapter(
  stores: ChapterCoreStores,
  input: CreateChapterInput,
): Promise<CreateChapterResult> {
  const lessonId = input.lessonId.trim();

  // 1. Validate — zero store calls on failure.
  const titleResult = validateTitle(input.title);
  if ("reason" in titleResult) {
    return { ok: false, reason: titleResult.reason };
  }
  if (!isValidStartSeconds(input.startSeconds)) {
    return { ok: false, reason: "out_of_range" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the lesson — existence check AND source of courseId/duration.
  const lesson = await stores.lessonStore.findLessonForChapter(lessonId);
  if (lesson === null || lesson.type !== "lesson") {
    return { ok: false, reason: "not_found" };
  }

  // 4. ER2 duration bound — skip the upper bound only when durationSeconds
  //    is null; never trust any client-supplied duration.
  if (lesson.durationSeconds !== null && input.startSeconds >= lesson.durationSeconds) {
    return { ok: false, reason: "out_of_range" };
  }

  // 5. Ownership.
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(lesson.courseId, input.actorUserId);

  // 6. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 7. Write — ER1: P2002 on @@unique([lessonId,startSeconds]) means another
  //    chapter already sits at this second.
  try {
    const created = await stores.chapterStore.createChapter({
      lessonId,
      startSeconds: input.startSeconds,
      title: titleResult.title,
    });
    return { ok: true, chapterId: created.id };
  } catch (e) {
    if (isUniqueViolation(e)) {
      return { ok: false, reason: "duplicate_second" };
    }
    throw e;
  }
}

export interface UpdateChapterTitleInput {
  actorUserId: string;
  chapterId: string;
  title: string;
}

export async function updateChapterTitle(
  stores: ChapterCoreStores,
  input: UpdateChapterTitleInput,
): Promise<ChapterMutationResult> {
  const chapterId = input.chapterId.trim();

  // 1. Validate — zero store calls on failure.
  const titleResult = validateTitle(input.title);
  if ("reason" in titleResult) {
    return { ok: false, reason: titleResult.reason };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the chapter, then its lesson — existence checks AND source of
  //    courseId for the ownership probe.
  const chapter = await stores.chapterStore.findChapterById(chapterId);
  if (chapter === null) {
    return { ok: false, reason: "not_found" };
  }
  const lesson = await stores.lessonStore.findLessonForChapter(chapter.lessonId);
  if (lesson === null) {
    return { ok: false, reason: "not_found" };
  }

  // 4. Ownership.
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(lesson.courseId, input.actorUserId);

  // 5. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 6. Write — title-only, no unique constraint involved, no try/catch.
  await stores.chapterStore.updateTitle(chapterId, titleResult.title);
  return { ok: true };
}

export interface MoveChapterInput {
  actorUserId: string;
  chapterId: string;
  startSeconds: number;
}

export async function moveChapter(
  stores: ChapterCoreStores,
  input: MoveChapterInput,
): Promise<ChapterMutationResult> {
  const chapterId = input.chapterId.trim();

  // 1. Validate — zero store calls on failure.
  if (!isValidStartSeconds(input.startSeconds)) {
    return { ok: false, reason: "out_of_range" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the chapter, then its lesson — existence checks AND source of
  //    courseId/duration.
  const chapter = await stores.chapterStore.findChapterById(chapterId);
  if (chapter === null) {
    return { ok: false, reason: "not_found" };
  }
  const lesson = await stores.lessonStore.findLessonForChapter(chapter.lessonId);
  if (lesson === null) {
    return { ok: false, reason: "not_found" };
  }

  // 4. ER2 duration bound — skip the upper bound only when durationSeconds
  //    is null; never trust any client-supplied duration.
  if (lesson.durationSeconds !== null && input.startSeconds >= lesson.durationSeconds) {
    return { ok: false, reason: "out_of_range" };
  }

  // 5. Ownership.
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(lesson.courseId, input.actorUserId);

  // 6. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 7. Write — ER1: P2002 on @@unique([lessonId,startSeconds]) means another
  //    chapter already sits at this second.
  try {
    await stores.chapterStore.moveChapter(chapterId, input.startSeconds);
    return { ok: true };
  } catch (e) {
    if (isUniqueViolation(e)) {
      return { ok: false, reason: "duplicate_second" };
    }
    throw e;
  }
}

export interface DeleteChapterInput {
  actorUserId: string;
  chapterId: string;
}

export async function deleteChapter(
  stores: ChapterCoreStores,
  input: DeleteChapterInput,
): Promise<ChapterMutationResult> {
  const chapterId = input.chapterId.trim();

  // 1. No field validation for delete.

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the chapter, then its lesson — existence checks AND source of
  //    courseId for the ownership probe.
  const chapter = await stores.chapterStore.findChapterById(chapterId);
  if (chapter === null) {
    return { ok: false, reason: "not_found" };
  }
  const lesson = await stores.lessonStore.findLessonForChapter(chapter.lessonId);
  if (lesson === null) {
    return { ok: false, reason: "not_found" };
  }

  // 4. Ownership.
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(lesson.courseId, input.actorUserId);

  // 5. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 6. Delete — no try/catch, no unique constraint involved.
  await stores.chapterStore.deleteChapter(chapterId);
  return { ok: true };
}
