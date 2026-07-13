import { describe, it, expect } from "vitest";
import { updateCourse } from "./update-course-core";
import type { UpdateCourseStores } from "./update-course-core";
import type { CourseRow, CourseWriteStore, Role } from "./types";

// T3: pure admin-direct course metadata update. Mirrors create-course-core's
// "validate first, zero store calls on failure" and enroll-core's ownsCourse
// resolution (here resolved from the fetched course row rather than a
// dedicated isCourseTaughtBy probe).

const baseCourse: CourseRow = {
  id: "course-1",
  title: "Intro to React",
  description: null,
  slug: "intro-to-react",
  thumbnailUrl: null,
  priceTHB: null,
  teacherId: "teacher-1",
  accessType: "lifetime",
  durationDays: null,
  watchTimeCapHours: null,
  published: false,
};

function makeStores(opts: {
  role?: Role | null;
  courses?: Record<string, CourseRow | undefined>;
  /** If set, updateMeta records the call then throws this — for the
   * slug-collision (P2002) and non-collision-error paths. */
  updateMetaError?: unknown;
}): {
  stores: UpdateCourseStores;
  roleCalls: { count: number };
  findByIdCalls: string[];
  updateMetaCalls: Array<{ id: string; patch: unknown }>;
} {
  const roleCalls = { count: 0 };
  const findByIdCalls: string[] = [];
  const updateMetaCalls: Array<{ id: string; patch: unknown }> = [];

  const courseWriteStore: CourseWriteStore = {
    async createCourse() {
      throw new Error("not used in this test");
    },
    async findById(id: string) {
      findByIdCalls.push(id);
      return opts.courses?.[id] ?? null;
    },
    async updateMeta(id: string, patch) {
      updateMetaCalls.push({ id, patch });
      if (opts.updateMetaError !== undefined) {
        throw opts.updateMetaError;
      }
    },
    async deleteCourse() {
      /* not used in this test */
    },
    async countEnrollments() {
      return 0;
    },
  };

  const stores: UpdateCourseStores = {
    roleStore: {
      async getUserRole() {
        roleCalls.count++;
        return opts.role ?? null;
      },
    },
    courseWriteStore,
  };

  return { stores, roleCalls, findByIdCalls, updateMetaCalls };
}

const baseInput = {
  actorUserId: "teacher-1",
  courseId: "course-1",
  patch: { title: "Updated Title" },
};

describe("updateCourse", () => {
  it("happy edit — teacher owns the course -> ok:true, updateMeta called once with the patch", async () => {
    const { stores, updateMetaCalls } = makeStores({
      role: "teacher",
      courses: { "course-1": baseCourse },
    });

    const result = await updateCourse(stores, baseInput);

    expect(result).toEqual({ ok: true });
    expect(updateMetaCalls).toEqual([{ id: "course-1", patch: { title: "Updated Title" } }]);
  });

  it("happy edit — admin edits any course, regardless of teacherId -> ok:true", async () => {
    const { stores, updateMetaCalls } = makeStores({
      role: "admin",
      courses: { "course-1": baseCourse },
    });

    const result = await updateCourse(stores, {
      ...baseInput,
      actorUserId: "admin-1",
    });

    expect(result).toEqual({ ok: true });
    expect(updateMetaCalls).toHaveLength(1);
  });

  it("invalid patch — empty title -> invalid_input, zero store calls (not even getUserRole)", async () => {
    const { stores, roleCalls, findByIdCalls, updateMetaCalls } = makeStores({
      role: "admin",
      courses: { "course-1": baseCourse },
    });

    const result = await updateCourse(stores, { ...baseInput, patch: { title: "   " } });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(findByIdCalls).toEqual([]);
    expect(updateMetaCalls).toEqual([]);
  });

  it("invalid patch — accessType duration without durationDays -> invalid_input, zero store calls", async () => {
    const { stores, roleCalls, updateMetaCalls } = makeStores({
      role: "admin",
      courses: { "course-1": baseCourse },
    });

    const result = await updateCourse(stores, {
      ...baseInput,
      patch: { accessType: "duration" },
    });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(updateMetaCalls).toEqual([]);
  });

  it("invalid patch — blank slug -> invalid_input, zero store calls", async () => {
    const { stores, roleCalls, updateMetaCalls } = makeStores({
      role: "admin",
      courses: { "course-1": baseCourse },
    });

    const result = await updateCourse(stores, { ...baseInput, patch: { slug: "   " } });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(updateMetaCalls).toEqual([]);
  });

  it("invalid patch — accessType duration with non-positive durationDays -> invalid_input, zero store calls", async () => {
    const { stores, updateMetaCalls } = makeStores({
      role: "admin",
      courses: { "course-1": baseCourse },
    });

    const result = await updateCourse(stores, {
      ...baseInput,
      patch: { accessType: "duration", durationDays: 0 },
    });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(updateMetaCalls).toEqual([]);
  });

  it("non-staff (student) refused -> not_staff, zero updateMeta calls", async () => {
    const { stores, updateMetaCalls } = makeStores({
      role: "student",
      courses: { "course-1": baseCourse },
    });

    const result = await updateCourse(stores, { ...baseInput, actorUserId: "student-1" });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(updateMetaCalls).toEqual([]);
  });

  it("null role (deleted user) refused -> not_staff, zero updateMeta calls", async () => {
    const { stores, updateMetaCalls } = makeStores({
      role: null,
      courses: { "course-1": baseCourse },
    });

    const result = await updateCourse(stores, { ...baseInput, actorUserId: "ghost" });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(updateMetaCalls).toEqual([]);
  });

  it("teacher NOT owning the course -> not_owner, zero updateMeta calls", async () => {
    const { stores, updateMetaCalls } = makeStores({
      role: "teacher",
      courses: { "course-1": { ...baseCourse, teacherId: "teacher-other" } },
    });

    const result = await updateCourse(stores, { ...baseInput, actorUserId: "teacher-1" });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(updateMetaCalls).toEqual([]);
  });

  it("course not found -> course_not_found, zero updateMeta calls", async () => {
    const { stores, updateMetaCalls } = makeStores({
      role: "admin",
      courses: {},
    });

    const result = await updateCourse(stores, { ...baseInput, courseId: "ghost-course" });

    expect(result).toEqual({ ok: false, reason: "course_not_found" });
    expect(updateMetaCalls).toEqual([]);
  });

  it("slug collision (P2002) on updateMeta -> slug_unavailable, not an uncaught throw", async () => {
    const { stores, updateMetaCalls } = makeStores({
      role: "admin",
      courses: { "course-1": baseCourse },
      updateMetaError: { code: "P2002" },
    });

    const result = await updateCourse(stores, {
      ...baseInput,
      patch: { slug: "taken-slug" },
    });

    expect(result).toEqual({ ok: false, reason: "slug_unavailable" });
    // The write was attempted once (no pre-check) before the collision surfaced.
    expect(updateMetaCalls).toHaveLength(1);
  });

  it("non-collision error on updateMeta propagates (never silently swallowed)", async () => {
    const boom = new Error("db down");
    const { stores } = makeStores({
      role: "admin",
      courses: { "course-1": baseCourse },
      updateMetaError: boom,
    });

    await expect(updateCourse(stores, baseInput)).rejects.toThrow("db down");
  });
});
