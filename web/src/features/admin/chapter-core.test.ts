import { describe, it, expect } from "vitest";
import { createChapter, updateChapterTitle, moveChapter, deleteChapter } from "./chapter-core";
import type { ChapterCoreStores } from "./chapter-core";
import type { ChapterRow, ChapterStore, CreateChapterData, LessonForChapterRow, Role } from "./types";

// Chapter creation tool PR-A — T1: pure in-video Chapter authoring core.
// Mirrors content-node-core.test.ts's gate order: validate (zero store calls
// on failure) -> resolve role fresh -> fetch the target row (lesson for
// create; chapter then its lesson for update/move/delete) -> ER2 duration
// bound -> resolve ownsCourse -> authorize manageCourse BEFORE any write ->
// write. createChapter/moveChapter additionally translate a P2002 on
// @@unique([lessonId,startSeconds]) into "duplicate_second" (ER1).

function makeStores(opts: {
  role?: Role | null;
  lessons?: Record<string, LessonForChapterRow | undefined>;
  chapters?: Record<string, ChapterRow | undefined>;
  ownedCourseIds?: string[];
  createChapterThrows?: unknown;
  moveChapterThrows?: unknown;
}): {
  stores: ChapterCoreStores;
  roleCalls: { count: number };
  createChapterCalls: CreateChapterData[];
  updateTitleCalls: Array<{ id: string; title: string }>;
  moveChapterCalls: Array<{ id: string; startSeconds: number }>;
  deleteChapterCalls: string[];
  isCourseTaughtByCalls: Array<{ courseId: string; userId: string }>;
} {
  const roleCalls = { count: 0 };
  const createChapterCalls: CreateChapterData[] = [];
  const updateTitleCalls: Array<{ id: string; title: string }> = [];
  const moveChapterCalls: Array<{ id: string; startSeconds: number }> = [];
  const deleteChapterCalls: string[] = [];
  const isCourseTaughtByCalls: Array<{ courseId: string; userId: string }> = [];

  const chapterStore: ChapterStore = {
    async findChapterById(id: string) {
      return opts.chapters?.[id] ?? null;
    },
    async listByLesson() {
      return [];
    },
    async createChapter(data: CreateChapterData) {
      if (opts.createChapterThrows !== undefined) {
        throw opts.createChapterThrows;
      }
      createChapterCalls.push(data);
      return { id: "new-chapter-1" };
    },
    async updateTitle(id: string, title: string) {
      updateTitleCalls.push({ id, title });
    },
    async moveChapter(id: string, startSeconds: number) {
      if (opts.moveChapterThrows !== undefined) {
        throw opts.moveChapterThrows;
      }
      moveChapterCalls.push({ id, startSeconds });
    },
    async deleteChapter(id: string) {
      deleteChapterCalls.push(id);
    },
  };

  const stores: ChapterCoreStores = {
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
    lessonStore: {
      async findLessonForChapter(lessonId: string) {
        return opts.lessons?.[lessonId] ?? null;
      },
    },
    chapterStore,
  };

  return {
    stores,
    roleCalls,
    createChapterCalls,
    updateTitleCalls,
    moveChapterCalls,
    deleteChapterCalls,
    isCourseTaughtByCalls,
  };
}

const lesson1: LessonForChapterRow = {
  id: "lesson-1",
  courseId: "course-1",
  type: "lesson",
  durationSeconds: 100,
};
const lessonNoDuration: LessonForChapterRow = {
  id: "lesson-2",
  courseId: "course-1",
  type: "lesson",
  durationSeconds: null,
};
const sectionNode: LessonForChapterRow = {
  id: "section-1",
  courseId: "course-1",
  type: "container",
  durationSeconds: null,
};
const chapter1: ChapterRow = {
  id: "chapter-1",
  lessonId: "lesson-1",
  startSeconds: 10,
  title: "Intro",
};

describe("createChapter", () => {
  describe("authz matrix", () => {
    it("admin -> ok:true regardless of ownership", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: "admin",
        lessons: { "lesson-1": lesson1 },
      });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: 5,
        title: "Intro",
      });

      expect(result).toEqual({ ok: true, chapterId: "new-chapter-1" });
      expect(createChapterCalls).toHaveLength(1);
    });

    it("teacher-owner -> ok:true", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: "teacher",
        ownedCourseIds: ["course-1"],
        lessons: { "lesson-1": lesson1 },
      });

      const result = await createChapter(stores, {
        actorUserId: "teacher-1",
        lessonId: "lesson-1",
        startSeconds: 5,
        title: "Intro",
      });

      expect(result).toEqual({ ok: true, chapterId: "new-chapter-1" });
      expect(createChapterCalls).toHaveLength(1);
    });

    it("teacher-nonowner -> not_owner, zero createChapter calls", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: "teacher",
        ownedCourseIds: [],
        lessons: { "lesson-1": lesson1 },
      });

      const result = await createChapter(stores, {
        actorUserId: "teacher-1",
        lessonId: "lesson-1",
        startSeconds: 5,
        title: "Intro",
      });

      expect(result).toEqual({ ok: false, reason: "not_owner" });
      expect(createChapterCalls).toHaveLength(0);
    });

    it("student -> not_staff, zero createChapter calls", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: "student",
        lessons: { "lesson-1": lesson1 },
      });

      const result = await createChapter(stores, {
        actorUserId: "student-1",
        lessonId: "lesson-1",
        startSeconds: 5,
        title: "Intro",
      });

      expect(result).toEqual({ ok: false, reason: "not_staff" });
      expect(createChapterCalls).toHaveLength(0);
    });

    it("null role -> not_staff, zero createChapter calls", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: null,
        lessons: { "lesson-1": lesson1 },
      });

      const result = await createChapter(stores, {
        actorUserId: "ghost",
        lessonId: "lesson-1",
        startSeconds: 5,
        title: "Intro",
      });

      expect(result).toEqual({ ok: false, reason: "not_staff" });
      expect(createChapterCalls).toHaveLength(0);
    });
  });

  describe("validation", () => {
    it("empty title -> empty_title, zero store calls (not even getUserRole)", async () => {
      const { stores, roleCalls, createChapterCalls } = makeStores({ role: "admin" });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: 5,
        title: "",
      });

      expect(result).toEqual({ ok: false, reason: "empty_title" });
      expect(roleCalls.count).toBe(0);
      expect(createChapterCalls).toHaveLength(0);
    });

    it("whitespace-only title -> empty_title, zero store calls", async () => {
      const { stores, roleCalls, createChapterCalls } = makeStores({ role: "admin" });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: 5,
        title: "   ",
      });

      expect(result).toEqual({ ok: false, reason: "empty_title" });
      expect(roleCalls.count).toBe(0);
      expect(createChapterCalls).toHaveLength(0);
    });

    it("title length 101 -> title_too_long, zero store calls", async () => {
      const { stores, roleCalls, createChapterCalls } = makeStores({ role: "admin" });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: 5,
        title: "a".repeat(101),
      });

      expect(result).toEqual({ ok: false, reason: "title_too_long" });
      expect(roleCalls.count).toBe(0);
      expect(createChapterCalls).toHaveLength(0);
    });

    it("title length exactly 100 -> passes validation (not title_too_long)", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: "admin",
        lessons: { "lesson-1": lesson1 },
      });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: 5,
        title: "a".repeat(100),
      });

      expect(result).toEqual({ ok: true, chapterId: "new-chapter-1" });
      expect(createChapterCalls).toHaveLength(1);
    });

    it("negative startSeconds -> out_of_range, zero store calls", async () => {
      const { stores, roleCalls, createChapterCalls } = makeStores({ role: "admin" });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: -1,
        title: "Intro",
      });

      expect(result).toEqual({ ok: false, reason: "out_of_range" });
      expect(roleCalls.count).toBe(0);
      expect(createChapterCalls).toHaveLength(0);
    });

    it("NaN startSeconds -> out_of_range, zero store calls", async () => {
      const { stores, roleCalls, createChapterCalls } = makeStores({ role: "admin" });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: NaN,
        title: "Intro",
      });

      expect(result).toEqual({ ok: false, reason: "out_of_range" });
      expect(roleCalls.count).toBe(0);
      expect(createChapterCalls).toHaveLength(0);
    });
  });

  describe("ER2 duration bound", () => {
    it("startSeconds >= durationSeconds -> out_of_range", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: "admin",
        lessons: { "lesson-1": lesson1 },
      });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: 150,
        title: "Intro",
      });

      expect(result).toEqual({ ok: false, reason: "out_of_range" });
      expect(createChapterCalls).toHaveLength(0);
    });

    it("startSeconds exactly == durationSeconds -> out_of_range (boundary)", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: "admin",
        lessons: { "lesson-1": lesson1 },
      });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: 100,
        title: "Intro",
      });

      expect(result).toEqual({ ok: false, reason: "out_of_range" });
      expect(createChapterCalls).toHaveLength(0);
    });

    it("startSeconds == durationSeconds-1 -> ok", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: "admin",
        lessons: { "lesson-1": lesson1 },
      });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: 99,
        title: "Intro",
      });

      expect(result).toEqual({ ok: true, chapterId: "new-chapter-1" });
      expect(createChapterCalls).toHaveLength(1);
    });

    it("durationSeconds null -> upper bound skipped, large startSeconds still ok", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: "admin",
        lessons: { "lesson-2": lessonNoDuration },
      });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-2",
        startSeconds: 999_999,
        title: "Intro",
      });

      expect(result).toEqual({ ok: true, chapterId: "new-chapter-1" });
      expect(createChapterCalls).toHaveLength(1);
    });
  });

  describe("not_found", () => {
    it("missing lesson -> not_found, zero createChapter calls", async () => {
      const { stores, createChapterCalls } = makeStores({ role: "admin", lessons: {} });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "ghost-lesson",
        startSeconds: 5,
        title: "Intro",
      });

      expect(result).toEqual({ ok: false, reason: "not_found" });
      expect(createChapterCalls).toHaveLength(0);
    });

    it("target node type !== lesson -> not_found, zero createChapter calls", async () => {
      const { stores, createChapterCalls } = makeStores({
        role: "admin",
        lessons: { "section-1": sectionNode },
      });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "section-1",
        startSeconds: 5,
        title: "Intro",
      });

      expect(result).toEqual({ ok: false, reason: "not_found" });
      expect(createChapterCalls).toHaveLength(0);
    });
  });

  describe("ER1 duplicate_second (P2002)", () => {
    it("P2002 on createChapter -> duplicate_second", async () => {
      const { stores } = makeStores({
        role: "admin",
        lessons: { "lesson-1": lesson1 },
        createChapterThrows: { code: "P2002" },
      });

      const result = await createChapter(stores, {
        actorUserId: "admin-1",
        lessonId: "lesson-1",
        startSeconds: 5,
        title: "Intro",
      });

      expect(result).toEqual({ ok: false, reason: "duplicate_second" });
    });

    it("non-P2002 error rethrows", async () => {
      const { stores } = makeStores({
        role: "admin",
        lessons: { "lesson-1": lesson1 },
        createChapterThrows: new Error("db down"),
      });

      await expect(
        createChapter(stores, {
          actorUserId: "admin-1",
          lessonId: "lesson-1",
          startSeconds: 5,
          title: "Intro",
        }),
      ).rejects.toThrow("db down");
    });
  });

  it("happy path -> createChapter called with trimmed title + expected args", async () => {
    const { stores, createChapterCalls } = makeStores({
      role: "admin",
      lessons: { "lesson-1": lesson1 },
    });

    const result = await createChapter(stores, {
      actorUserId: "admin-1",
      lessonId: "lesson-1",
      startSeconds: 42,
      title: "  Getting Started  ",
    });

    expect(result).toEqual({ ok: true, chapterId: "new-chapter-1" });
    expect(createChapterCalls).toEqual([
      { lessonId: "lesson-1", startSeconds: 42, title: "Getting Started" },
    ]);
  });
});

describe("updateChapterTitle", () => {
  describe("authz matrix", () => {
    it("admin -> ok:true", async () => {
      const { stores, updateTitleCalls } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await updateChapterTitle(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        title: "New Title",
      });

      expect(result).toEqual({ ok: true });
      expect(updateTitleCalls).toEqual([{ id: "chapter-1", title: "New Title" }]);
    });

    it("teacher-owner -> ok:true", async () => {
      const { stores, updateTitleCalls } = makeStores({
        role: "teacher",
        ownedCourseIds: ["course-1"],
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await updateChapterTitle(stores, {
        actorUserId: "teacher-1",
        chapterId: "chapter-1",
        title: "New Title",
      });

      expect(result).toEqual({ ok: true });
      expect(updateTitleCalls).toHaveLength(1);
    });

    it("teacher-nonowner -> not_owner, zero updateTitle calls", async () => {
      const { stores, updateTitleCalls } = makeStores({
        role: "teacher",
        ownedCourseIds: [],
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await updateChapterTitle(stores, {
        actorUserId: "teacher-1",
        chapterId: "chapter-1",
        title: "New Title",
      });

      expect(result).toEqual({ ok: false, reason: "not_owner" });
      expect(updateTitleCalls).toHaveLength(0);
    });

    it("student -> not_staff, zero updateTitle calls", async () => {
      const { stores, updateTitleCalls } = makeStores({
        role: "student",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await updateChapterTitle(stores, {
        actorUserId: "student-1",
        chapterId: "chapter-1",
        title: "New Title",
      });

      expect(result).toEqual({ ok: false, reason: "not_staff" });
      expect(updateTitleCalls).toHaveLength(0);
    });

    it("null role -> not_staff, zero updateTitle calls", async () => {
      const { stores, updateTitleCalls } = makeStores({
        role: null,
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await updateChapterTitle(stores, {
        actorUserId: "ghost",
        chapterId: "chapter-1",
        title: "New Title",
      });

      expect(result).toEqual({ ok: false, reason: "not_staff" });
      expect(updateTitleCalls).toHaveLength(0);
    });
  });

  describe("validation", () => {
    it("empty title -> empty_title, zero store calls (not even getUserRole)", async () => {
      const { stores, roleCalls, updateTitleCalls } = makeStores({ role: "admin" });

      const result = await updateChapterTitle(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        title: "   ",
      });

      expect(result).toEqual({ ok: false, reason: "empty_title" });
      expect(roleCalls.count).toBe(0);
      expect(updateTitleCalls).toHaveLength(0);
    });

    it("title length 101 -> title_too_long, zero store calls", async () => {
      const { stores, roleCalls, updateTitleCalls } = makeStores({ role: "admin" });

      const result = await updateChapterTitle(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        title: "a".repeat(101),
      });

      expect(result).toEqual({ ok: false, reason: "title_too_long" });
      expect(roleCalls.count).toBe(0);
      expect(updateTitleCalls).toHaveLength(0);
    });
  });

  describe("not_found", () => {
    it("missing chapter -> not_found, zero updateTitle calls", async () => {
      const { stores, updateTitleCalls } = makeStores({ role: "admin", chapters: {} });

      const result = await updateChapterTitle(stores, {
        actorUserId: "admin-1",
        chapterId: "ghost-chapter",
        title: "New Title",
      });

      expect(result).toEqual({ ok: false, reason: "not_found" });
      expect(updateTitleCalls).toHaveLength(0);
    });

    it("chapter's lesson missing -> not_found, zero updateTitle calls", async () => {
      const { stores, updateTitleCalls } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: {},
      });

      const result = await updateChapterTitle(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        title: "New Title",
      });

      expect(result).toEqual({ ok: false, reason: "not_found" });
      expect(updateTitleCalls).toHaveLength(0);
    });
  });
});

describe("moveChapter", () => {
  describe("authz matrix", () => {
    it("admin -> ok:true", async () => {
      const { stores, moveChapterCalls } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await moveChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        startSeconds: 20,
      });

      expect(result).toEqual({ ok: true });
      expect(moveChapterCalls).toEqual([{ id: "chapter-1", startSeconds: 20 }]);
    });

    it("teacher-owner -> ok:true", async () => {
      const { stores, moveChapterCalls } = makeStores({
        role: "teacher",
        ownedCourseIds: ["course-1"],
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await moveChapter(stores, {
        actorUserId: "teacher-1",
        chapterId: "chapter-1",
        startSeconds: 20,
      });

      expect(result).toEqual({ ok: true });
      expect(moveChapterCalls).toHaveLength(1);
    });

    it("teacher-nonowner -> not_owner, zero moveChapter calls", async () => {
      const { stores, moveChapterCalls } = makeStores({
        role: "teacher",
        ownedCourseIds: [],
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await moveChapter(stores, {
        actorUserId: "teacher-1",
        chapterId: "chapter-1",
        startSeconds: 20,
      });

      expect(result).toEqual({ ok: false, reason: "not_owner" });
      expect(moveChapterCalls).toHaveLength(0);
    });

    it("student -> not_staff, zero moveChapter calls", async () => {
      const { stores, moveChapterCalls } = makeStores({
        role: "student",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await moveChapter(stores, {
        actorUserId: "student-1",
        chapterId: "chapter-1",
        startSeconds: 20,
      });

      expect(result).toEqual({ ok: false, reason: "not_staff" });
      expect(moveChapterCalls).toHaveLength(0);
    });

    it("null role -> not_staff, zero moveChapter calls", async () => {
      const { stores, moveChapterCalls } = makeStores({
        role: null,
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await moveChapter(stores, {
        actorUserId: "ghost",
        chapterId: "chapter-1",
        startSeconds: 20,
      });

      expect(result).toEqual({ ok: false, reason: "not_staff" });
      expect(moveChapterCalls).toHaveLength(0);
    });
  });

  describe("validation", () => {
    it("negative startSeconds -> out_of_range, zero store calls", async () => {
      const { stores, roleCalls, moveChapterCalls } = makeStores({ role: "admin" });

      const result = await moveChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        startSeconds: -5,
      });

      expect(result).toEqual({ ok: false, reason: "out_of_range" });
      expect(roleCalls.count).toBe(0);
      expect(moveChapterCalls).toHaveLength(0);
    });

    it("NaN startSeconds -> out_of_range, zero store calls", async () => {
      const { stores, roleCalls, moveChapterCalls } = makeStores({ role: "admin" });

      const result = await moveChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        startSeconds: NaN,
      });

      expect(result).toEqual({ ok: false, reason: "out_of_range" });
      expect(roleCalls.count).toBe(0);
      expect(moveChapterCalls).toHaveLength(0);
    });
  });

  describe("ER2 duration bound", () => {
    it("startSeconds >= durationSeconds -> out_of_range", async () => {
      const { stores, moveChapterCalls } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await moveChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        startSeconds: 150,
      });

      expect(result).toEqual({ ok: false, reason: "out_of_range" });
      expect(moveChapterCalls).toHaveLength(0);
    });

    it("startSeconds exactly == durationSeconds -> out_of_range (boundary)", async () => {
      const { stores, moveChapterCalls } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await moveChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        startSeconds: 100,
      });

      expect(result).toEqual({ ok: false, reason: "out_of_range" });
      expect(moveChapterCalls).toHaveLength(0);
    });

    it("startSeconds == durationSeconds-1 -> ok", async () => {
      const { stores, moveChapterCalls } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await moveChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        startSeconds: 99,
      });

      expect(result).toEqual({ ok: true });
      expect(moveChapterCalls).toHaveLength(1);
    });

    it("durationSeconds null -> upper bound skipped", async () => {
      const chapterOnNoDurationLesson: ChapterRow = {
        id: "chapter-2",
        lessonId: "lesson-2",
        startSeconds: 10,
        title: "Intro",
      };
      const { stores, moveChapterCalls } = makeStores({
        role: "admin",
        chapters: { "chapter-2": chapterOnNoDurationLesson },
        lessons: { "lesson-2": lessonNoDuration },
      });

      const result = await moveChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-2",
        startSeconds: 999_999,
      });

      expect(result).toEqual({ ok: true });
      expect(moveChapterCalls).toHaveLength(1);
    });
  });

  describe("not_found", () => {
    it("missing chapter -> not_found, zero moveChapter calls", async () => {
      const { stores, moveChapterCalls } = makeStores({ role: "admin", chapters: {} });

      const result = await moveChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "ghost-chapter",
        startSeconds: 20,
      });

      expect(result).toEqual({ ok: false, reason: "not_found" });
      expect(moveChapterCalls).toHaveLength(0);
    });

    it("chapter's lesson missing -> not_found, zero moveChapter calls", async () => {
      const { stores, moveChapterCalls } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: {},
      });

      const result = await moveChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        startSeconds: 20,
      });

      expect(result).toEqual({ ok: false, reason: "not_found" });
      expect(moveChapterCalls).toHaveLength(0);
    });
  });

  describe("ER1 duplicate_second (P2002)", () => {
    it("P2002 on moveChapter -> duplicate_second", async () => {
      const { stores } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
        moveChapterThrows: { code: "P2002" },
      });

      const result = await moveChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
        startSeconds: 20,
      });

      expect(result).toEqual({ ok: false, reason: "duplicate_second" });
    });

    it("non-P2002 error rethrows", async () => {
      const { stores } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
        moveChapterThrows: new Error("db down"),
      });

      await expect(
        moveChapter(stores, {
          actorUserId: "admin-1",
          chapterId: "chapter-1",
          startSeconds: 20,
        }),
      ).rejects.toThrow("db down");
    });
  });
});

describe("deleteChapter", () => {
  describe("authz matrix", () => {
    it("admin -> ok:true", async () => {
      const { stores, deleteChapterCalls } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await deleteChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
      });

      expect(result).toEqual({ ok: true });
      expect(deleteChapterCalls).toEqual(["chapter-1"]);
    });

    it("teacher-owner -> ok:true", async () => {
      const { stores, deleteChapterCalls } = makeStores({
        role: "teacher",
        ownedCourseIds: ["course-1"],
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await deleteChapter(stores, {
        actorUserId: "teacher-1",
        chapterId: "chapter-1",
      });

      expect(result).toEqual({ ok: true });
      expect(deleteChapterCalls).toHaveLength(1);
    });

    it("teacher-nonowner -> not_owner, zero deleteChapter calls", async () => {
      const { stores, deleteChapterCalls } = makeStores({
        role: "teacher",
        ownedCourseIds: [],
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await deleteChapter(stores, {
        actorUserId: "teacher-1",
        chapterId: "chapter-1",
      });

      expect(result).toEqual({ ok: false, reason: "not_owner" });
      expect(deleteChapterCalls).toHaveLength(0);
    });

    it("student -> not_staff, zero deleteChapter calls", async () => {
      const { stores, deleteChapterCalls } = makeStores({
        role: "student",
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await deleteChapter(stores, {
        actorUserId: "student-1",
        chapterId: "chapter-1",
      });

      expect(result).toEqual({ ok: false, reason: "not_staff" });
      expect(deleteChapterCalls).toHaveLength(0);
    });

    it("null role -> not_staff, zero deleteChapter calls", async () => {
      const { stores, deleteChapterCalls } = makeStores({
        role: null,
        chapters: { "chapter-1": chapter1 },
        lessons: { "lesson-1": lesson1 },
      });

      const result = await deleteChapter(stores, {
        actorUserId: "ghost",
        chapterId: "chapter-1",
      });

      expect(result).toEqual({ ok: false, reason: "not_staff" });
      expect(deleteChapterCalls).toHaveLength(0);
    });
  });

  describe("not_found", () => {
    it("missing chapter -> not_found, zero deleteChapter calls", async () => {
      const { stores, deleteChapterCalls } = makeStores({ role: "admin", chapters: {} });

      const result = await deleteChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "ghost-chapter",
      });

      expect(result).toEqual({ ok: false, reason: "not_found" });
      expect(deleteChapterCalls).toHaveLength(0);
    });

    it("chapter's lesson missing -> not_found, zero deleteChapter calls", async () => {
      const { stores, deleteChapterCalls } = makeStores({
        role: "admin",
        chapters: { "chapter-1": chapter1 },
        lessons: {},
      });

      const result = await deleteChapter(stores, {
        actorUserId: "admin-1",
        chapterId: "chapter-1",
      });

      expect(result).toEqual({ ok: false, reason: "not_found" });
      expect(deleteChapterCalls).toHaveLength(0);
    });
  });
});
