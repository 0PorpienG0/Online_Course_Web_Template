import { describe, it, expect } from "vitest";
import { listCourseRoster } from "./course-roster-core";
import type { CourseRosterStores } from "./course-roster-core";
import type { Role, CourseStudentRow, CourseRow } from "./types";

// F3 — per-course student roster (admin course editor).
//
// Gate ordering mirrors revoke-core.ts's Test-1 invariant: authorizeAdminAction
// runs BEFORE any enrollment/course store call, so a teacher cannot probe a
// foreign course's roster. On success, the course's own teacher (self-
// enrollment used for preview) is filtered out of the returned students.

const ALICE: CourseStudentRow = {
  userId: "student-1",
  name: "Alice",
  email: "alice@example.com",
  enrolledAt: new Date("2026-01-01T00:00:00.000Z"),
  expiresAt: null,
  watchSecondsUsed: 120,
  watchCapSeconds: null,
};

const TEACHER_SELF_ENROLLMENT: CourseStudentRow = {
  userId: "teacher-1",
  name: "Teacher Self",
  email: "teacher@example.com",
  enrolledAt: new Date("2026-01-02T00:00:00.000Z"),
  expiresAt: null,
  watchSecondsUsed: 30,
  watchCapSeconds: null,
};

function baseCourseRow(teacherId: string): CourseRow {
  return {
    id: "course-1",
    title: "Course One",
    description: null,
    slug: "course-one",
    thumbnailUrl: null,
    priceTHB: null,
    teacherId,
    accessType: "lifetime",
    durationDays: null,
    watchTimeCapHours: null,
    published: true,
  };
}

function makeStores(opts: {
  role: Role | null;
  ownsCourse?: boolean;
  course?: CourseRow | null;
  students?: CourseStudentRow[];
}): {
  stores: CourseRosterStores;
  isCourseTaughtByCalls: number[];
  findByIdCalls: string[];
  listStudentsInCourseCalls: string[];
} {
  const isCourseTaughtByCalls: number[] = [];
  const findByIdCalls: string[] = [];
  const listStudentsInCourseCalls: string[] = [];

  const stores: CourseRosterStores = {
    roleStore: {
      async getUserRole() {
        return opts.role;
      },
    },
    courseStore: {
      async isCourseTaughtBy() {
        isCourseTaughtByCalls.push(1);
        return opts.ownsCourse ?? false;
      },
      async findById(id: string) {
        findByIdCalls.push(id);
        return opts.course === undefined ? baseCourseRow("teacher-1") : opts.course;
      },
    },
    enrollmentListStore: {
      async listStudentsInCourse(courseId: string) {
        listStudentsInCourseCalls.push(courseId);
        return opts.students ?? [ALICE, TEACHER_SELF_ENROLLMENT];
      },
    },
  };

  return { stores, isCourseTaughtByCalls, findByIdCalls, listStudentsInCourseCalls };
}

const input = { actorUserId: "actor-1", courseId: "course-1" };

describe("listCourseRoster", () => {
  it("student role -> refused not_staff, no store calls at all", async () => {
    const { stores, findByIdCalls, listStudentsInCourseCalls } = makeStores({ role: "student" });
    const result = await listCourseRoster(stores, input);
    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(findByIdCalls).toHaveLength(0);
    expect(listStudentsInCourseCalls).toHaveLength(0);
  });

  it("null role (deleted user) -> refused not_staff, no store calls at all", async () => {
    const { stores, findByIdCalls, listStudentsInCourseCalls } = makeStores({ role: null });
    const result = await listCourseRoster(stores, input);
    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(findByIdCalls).toHaveLength(0);
    expect(listStudentsInCourseCalls).toHaveLength(0);
  });

  it("teacher not owning course -> refused not_owner, no roster/course lookup", async () => {
    const { stores, findByIdCalls, listStudentsInCourseCalls } = makeStores({
      role: "teacher",
      ownsCourse: false,
    });
    const result = await listCourseRoster(stores, input);
    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(findByIdCalls).toHaveLength(0);
    expect(listStudentsInCourseCalls).toHaveLength(0);
  });

  it("teacher owning course -> ok, returns roster with the teacher's own enrollment excluded", async () => {
    const { stores, listStudentsInCourseCalls, findByIdCalls } = makeStores({
      role: "teacher",
      ownsCourse: true,
      course: baseCourseRow("teacher-1"),
      students: [ALICE, TEACHER_SELF_ENROLLMENT],
    });
    const result = await listCourseRoster(stores, input);
    expect(result).toEqual({ ok: true, students: [ALICE] });
    expect(listStudentsInCourseCalls).toEqual(["course-1"]);
    expect(findByIdCalls).toEqual(["course-1"]);
  });

  it("admin -> ok for any course, regardless of ownership, isCourseTaughtBy never called", async () => {
    const { stores, isCourseTaughtByCalls } = makeStores({
      role: "admin",
      course: baseCourseRow("teacher-1"),
      students: [ALICE, TEACHER_SELF_ENROLLMENT],
    });
    const result = await listCourseRoster(stores, input);
    expect(result).toEqual({ ok: true, students: [ALICE] });
    expect(isCourseTaughtByCalls).toHaveLength(0);
  });

  it("no teacher self-enrollment present -> roster unchanged", async () => {
    const { stores } = makeStores({
      role: "admin",
      course: baseCourseRow("teacher-1"),
      students: [ALICE],
    });
    const result = await listCourseRoster(stores, input);
    expect(result).toEqual({ ok: true, students: [ALICE] });
  });

  it("course not found (findById -> null) -> roster returned unfiltered (nothing to exclude)", async () => {
    const { stores } = makeStores({
      role: "admin",
      course: null,
      students: [ALICE, TEACHER_SELF_ENROLLMENT],
    });
    const result = await listCourseRoster(stores, input);
    expect(result).toEqual({ ok: true, students: [ALICE, TEACHER_SELF_ENROLLMENT] });
  });
});
