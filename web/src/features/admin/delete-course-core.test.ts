import { describe, it, expect } from "vitest";
import { deleteCourse } from "./delete-course-core";
import type { DeleteCourseStores } from "./delete-course-core";
import type { CourseRow, CourseWriteStore, Role } from "./types";

// T4: pure admin-direct course delete. Mirrors update-course-core's ownsCourse
// resolution (fetch the course, derive ownership from its teacherId) and gate
// ordering, plus a new type-to-confirm guard that must run AFTER
// authorization (so an unauthorized caller can never use the confirmation
// check to probe another course's exact title).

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
}): {
  stores: DeleteCourseStores;
  roleCalls: { count: number };
  findByIdCalls: string[];
  deleteCourseCalls: string[];
} {
  const roleCalls = { count: 0 };
  const findByIdCalls: string[] = [];
  const deleteCourseCalls: string[] = [];

  const courseWriteStore: CourseWriteStore = {
    async createCourse() {
      throw new Error("not used in this test");
    },
    async findById(id: string) {
      findByIdCalls.push(id);
      return opts.courses?.[id] ?? null;
    },
    async updateMeta() {
      /* not used in this test */
    },
    async deleteCourse(id: string) {
      deleteCourseCalls.push(id);
    },
    async countEnrollments() {
      return 0;
    },
  };

  const stores: DeleteCourseStores = {
    roleStore: {
      async getUserRole() {
        roleCalls.count++;
        return opts.role ?? null;
      },
    },
    courseWriteStore,
  };

  return { stores, roleCalls, findByIdCalls, deleteCourseCalls };
}

const baseInput = {
  actorUserId: "teacher-1",
  courseId: "course-1",
  confirmationTitle: "Intro to React",
};

describe("deleteCourse", () => {
  it("wrong confirmation title -> confirmation_mismatch, zero deleteCourse calls", async () => {
    const { stores, deleteCourseCalls } = makeStores({
      role: "teacher",
      courses: { "course-1": baseCourse },
    });

    const result = await deleteCourse(stores, {
      ...baseInput,
      confirmationTitle: "Wrong Title",
    });

    expect(result).toEqual({ ok: false, reason: "confirmation_mismatch" });
    expect(deleteCourseCalls).toEqual([]);
  });

  it("right title but teacher does not own the course -> not_owner, zero deletes", async () => {
    const { stores, deleteCourseCalls } = makeStores({
      role: "teacher",
      courses: { "course-1": { ...baseCourse, teacherId: "teacher-other" } },
    });

    const result = await deleteCourse(stores, baseInput);

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(deleteCourseCalls).toEqual([]);
  });

  it("right title, owner teacher -> ok:true, deleteCourse called once", async () => {
    const { stores, deleteCourseCalls } = makeStores({
      role: "teacher",
      courses: { "course-1": baseCourse },
    });

    const result = await deleteCourse(stores, baseInput);

    expect(result).toEqual({ ok: true });
    expect(deleteCourseCalls).toEqual(["course-1"]);
  });

  it("right title, admin (non-owner) -> ok:true, deleteCourse called once", async () => {
    const { stores, deleteCourseCalls } = makeStores({
      role: "admin",
      courses: { "course-1": baseCourse },
    });

    const result = await deleteCourse(stores, {
      ...baseInput,
      actorUserId: "admin-1",
    });

    expect(result).toEqual({ ok: true });
    expect(deleteCourseCalls).toEqual(["course-1"]);
  });

  it("course not found -> course_not_found, zero deletes", async () => {
    const { stores, deleteCourseCalls } = makeStores({
      role: "admin",
      courses: {},
    });

    const result = await deleteCourse(stores, {
      ...baseInput,
      courseId: "ghost-course",
    });

    expect(result).toEqual({ ok: false, reason: "course_not_found" });
    expect(deleteCourseCalls).toEqual([]);
  });

  it("non-staff (student) refused -> not_staff, zero deletes, even with the right title", async () => {
    const { stores, deleteCourseCalls } = makeStores({
      role: "student",
      courses: { "course-1": baseCourse },
    });

    const result = await deleteCourse(stores, { ...baseInput, actorUserId: "student-1" });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(deleteCourseCalls).toEqual([]);
  });

  it("null role (deleted user) refused -> not_staff, zero deletes", async () => {
    const { stores, deleteCourseCalls } = makeStores({
      role: null,
      courses: { "course-1": baseCourse },
    });

    const result = await deleteCourse(stores, { ...baseInput, actorUserId: "ghost" });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(deleteCourseCalls).toEqual([]);
  });

  it("authorize precedes confirmation: unauthorized caller with the RIGHT title still gets a refusal, not a delete", async () => {
    const { stores, deleteCourseCalls } = makeStores({
      role: "teacher",
      courses: { "course-1": { ...baseCourse, teacherId: "teacher-other" } },
    });

    // confirmationTitle exactly matches the course's real title, but the
    // caller is a non-owning teacher — authorization must refuse first,
    // so this proves it never even gets to compare titles as a bypass path.
    const result = await deleteCourse(stores, {
      actorUserId: "teacher-1",
      courseId: "course-1",
      confirmationTitle: "Intro to React",
    });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(deleteCourseCalls).toEqual([]);
  });
});
