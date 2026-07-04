import { describe, it, expect } from "vitest";
import { listEnrollableCourses, type ListEnrollableCoursesStores } from "./enrollable-courses-core";
import { authorizeAdminAction } from "./capabilities";
import type { RoleStore, CourseStore, CourseOption, Role } from "./types";

// T1 — listEnrollableCourses core logic tests.
// Pure orchestration: injected fakes for RoleStore / CourseStore, no Prisma.
//
// Acceptance criteria:
//   AC1: admin → returns ALL courses (delegates to listForSelect).
//   AC2: teacher → returns ONLY owned courses (delegates to listOwnedBy with actor id).
//   AC3: student → returns [].
//   AC4: null role → returns [].
//   AC5: store-not-called guard — for student AND null, neither listForSelect nor
//        listOwnedBy is ever invoked.
//   AC6: anti-drift correspondence with authorizeAdminAction({action:"enroll", ...}).

// ── Fakes ────────────────────────────────────────────────────────────────────

function makeRoleStore(roles: Record<string, Role | null>): RoleStore {
  return {
    async getUserRole(userId: string) {
      return userId in roles ? roles[userId] : null;
    },
  };
}

interface FakeCourseStoreOptions {
  allCourses?: CourseOption[];
  ownedCourses?: Record<string, CourseOption[]>; // teacherId -> courses
}

function makeCourseStore(opts: FakeCourseStoreOptions): CourseStore & {
  listForSelectCalls: number;
  listOwnedByCalls: string[];
} {
  const calls = { listForSelectCalls: 0, listOwnedByCalls: [] as string[] };
  return {
    get listForSelectCalls() {
      return calls.listForSelectCalls;
    },
    get listOwnedByCalls() {
      return calls.listOwnedByCalls;
    },
    async isCourseTaughtBy() {
      return false;
    },
    async findPolicy() {
      return null;
    },
    async listForSelect() {
      calls.listForSelectCalls += 1;
      return opts.allCourses ?? [];
    },
    async listOwnedBy(teacherId: string) {
      calls.listOwnedByCalls.push(teacherId);
      return opts.ownedCourses?.[teacherId] ?? [];
    },
  };
}

function buildStores(input: {
  roles: Record<string, Role | null>;
  allCourses?: CourseOption[];
  ownedCourses?: Record<string, CourseOption[]>;
}): ListEnrollableCoursesStores & {
  courseStore: ReturnType<typeof makeCourseStore>;
} {
  const roleStore = makeRoleStore(input.roles);
  const courseStore = makeCourseStore({
    allCourses: input.allCourses,
    ownedCourses: input.ownedCourses,
  });
  return { roleStore, courseStore };
}

const allCourses: CourseOption[] = [
  { id: "course-1", title: "Course One" },
  { id: "course-2", title: "Course Two" },
];

const teacherOwnedCourses: CourseOption[] = [{ id: "course-1", title: "Course One" }];

// ── Role → scope mapping ─────────────────────────────────────────────────────

describe("listEnrollableCourses — role scoping", () => {
  it("AC1 — admin → returns ALL courses (delegates to listForSelect)", async () => {
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      allCourses,
    });

    const result = await listEnrollableCourses(stores, { actorUserId: "admin-1" });

    expect(result).toEqual(allCourses);
    expect(stores.courseStore.listForSelectCalls).toBe(1);
    expect(stores.courseStore.listOwnedByCalls).toEqual([]);
  });

  it("AC2 — teacher → returns ONLY owned courses (delegates to listOwnedBy with actor id)", async () => {
    const stores = buildStores({
      roles: { "teacher-1": "teacher" },
      allCourses,
      ownedCourses: { "teacher-1": teacherOwnedCourses },
    });

    const result = await listEnrollableCourses(stores, { actorUserId: "teacher-1" });

    expect(result).toEqual(teacherOwnedCourses);
    expect(stores.courseStore.listOwnedByCalls).toEqual(["teacher-1"]);
    expect(stores.courseStore.listForSelectCalls).toBe(0);
  });

  it("AC3 — student → returns []", async () => {
    const stores = buildStores({
      roles: { "student-1": "student" },
      allCourses,
    });

    const result = await listEnrollableCourses(stores, { actorUserId: "student-1" });

    expect(result).toEqual([]);
  });

  it("AC4 — null role (deleted user) → returns []", async () => {
    const stores = buildStores({
      roles: {},
      allCourses,
    });

    const result = await listEnrollableCourses(stores, { actorUserId: "ghost-actor" });

    expect(result).toEqual([]);
  });

  it("AC5 — store-not-called guard: student → neither listForSelect nor listOwnedBy invoked", async () => {
    const stores = buildStores({
      roles: { "student-1": "student" },
      allCourses,
    });

    await listEnrollableCourses(stores, { actorUserId: "student-1" });

    expect(stores.courseStore.listForSelectCalls).toBe(0);
    expect(stores.courseStore.listOwnedByCalls).toEqual([]);
  });

  it("AC5 — store-not-called guard: null role → neither listForSelect nor listOwnedBy invoked", async () => {
    const stores = buildStores({
      roles: {},
      allCourses,
    });

    await listEnrollableCourses(stores, { actorUserId: "ghost-actor" });

    expect(stores.courseStore.listForSelectCalls).toBe(0);
    expect(stores.courseStore.listOwnedByCalls).toEqual([]);
  });
});

// ── Anti-drift correspondence with authorizeAdminAction ──────────────────────

describe("listEnrollableCourses — anti-drift correspondence with authorizeAdminAction", () => {
  const cases: Array<{ role: Role | null; actorId: string }> = [
    { role: "admin", actorId: "admin-1" },
    { role: "teacher", actorId: "teacher-1" },
    { role: "student", actorId: "student-1" },
    { role: null, actorId: "ghost-actor" },
  ];

  for (const { role, actorId } of cases) {
    it(`role=${role ?? "null"} — list non-empty iff authorizeAdminAction({action:"enroll"}) permits`, async () => {
      const stores = buildStores({
        roles: role === null ? {} : { [actorId]: role },
        allCourses,
        ownedCourses: { [actorId]: teacherOwnedCourses },
      });

      const result = await listEnrollableCourses(stores, { actorUserId: actorId });

      // ownsCourse:true is the most permissive assumption for a teacher — if the
      // gate still denies under the best case, the list must be empty too.
      const gate = authorizeAdminAction({ action: "enroll", role, ownsCourse: true });

      if (gate.ok) {
        expect(result.length).toBeGreaterThan(0);
      } else {
        expect(result).toEqual([]);
      }
    });
  }
});
