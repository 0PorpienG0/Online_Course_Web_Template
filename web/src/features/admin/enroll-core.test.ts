import { describe, it, expect } from "vitest";
import { enrollStudents, type EnrollStores } from "./enroll-core";
import type {
  RoleStore,
  CourseStore,
  EnrollmentWriteStore,
  Role,
  CoursePolicy,
  EnrollmentTerms,
} from "./types";

// T5 — enrollStudents core logic tests.
// Pure orchestration: injected fakes for RoleStore / CourseStore /
// EnrollmentWriteStore, no Prisma, no "use server".
//
// Acceptance criteria (mirrors the plan's failure-mode list):
//   AC1: student role → not_staff, no write attempted.
//   AC2: deleted user (getUserRole → null) → not_staff, no write attempted.
//   AC3: teacher NOT owning course → not_owner, no findPolicy/write.
//   AC4: teacher owning course → proceeds to write.
//   AC5: admin on nonexistent course (findPolicy → null) → course_not_found.
//   AC6: happy path single → enrolled:[id].
//   AC7: bulk mixed (success / P2002 already-enrolled / other error failed)
//        partitions correctly, preserving input order per bucket.
//   AC8: resolveEnrollmentTerms output is passed through to create(), including
//        an override case.

// ── Fakes ────────────────────────────────────────────────────────────────────

function makeRoleStore(roles: Record<string, Role | null>): RoleStore {
  return {
    async getUserRole(userId: string) {
      return userId in roles ? roles[userId] : null;
    },
  };
}

interface FakeCourseStoreOptions {
  ownedBy?: Record<string, string>; // courseId -> teacherId
  policies?: Record<string, CoursePolicy | null>;
}

function makeCourseStore(opts: FakeCourseStoreOptions): CourseStore & {
  isCourseTaughtByCalls: Array<{ courseId: string; userId: string }>;
  findPolicyCalls: string[];
} {
  const isCourseTaughtByCalls: Array<{ courseId: string; userId: string }> = [];
  const findPolicyCalls: string[] = [];
  return {
    isCourseTaughtByCalls,
    findPolicyCalls,
    async isCourseTaughtBy(courseId: string, userId: string) {
      isCourseTaughtByCalls.push({ courseId, userId });
      return opts.ownedBy?.[courseId] === userId;
    },
    async findPolicy(courseId: string) {
      findPolicyCalls.push(courseId);
      return opts.policies?.[courseId] ?? null;
    },
    async listForSelect() {
      return [];
    },
    async listOwnedBy() {
      return [];
    },
  };
}

interface CreateCall {
  userId: string;
  courseId: string;
  terms: EnrollmentTerms;
}

function makeEnrollmentWriteStore(throwFor: Record<string, unknown> = {}): EnrollmentWriteStore & {
  createCalls: CreateCall[];
} {
  const createCalls: CreateCall[] = [];
  return {
    createCalls,
    async create(userId: string, courseId: string, terms: EnrollmentTerms) {
      createCalls.push({ userId, courseId, terms });
      if (userId in throwFor) {
        throw throwFor[userId];
      }
    },
    async deleteByUserCourse() {
      return 0;
    },
  };
}

const coursePolicy: CoursePolicy = {
  accessType: "lifetime",
  durationDays: null,
  watchTimeCapHours: null,
};

function buildStores(input: {
  roles: Record<string, Role | null>;
  ownedBy?: Record<string, string>;
  policies?: Record<string, CoursePolicy | null>;
  throwFor?: Record<string, unknown>;
}): EnrollStores & {
  courseStore: ReturnType<typeof makeCourseStore>;
  enrollmentWriteStore: ReturnType<typeof makeEnrollmentWriteStore>;
} {
  const roleStore = makeRoleStore(input.roles);
  const courseStore = makeCourseStore({ ownedBy: input.ownedBy, policies: input.policies });
  const enrollmentWriteStore = makeEnrollmentWriteStore(input.throwFor);
  return { roleStore, courseStore, enrollmentWriteStore };
}

// ── Authorization gate ───────────────────────────────────────────────────────

describe("enrollStudents — authorization gate", () => {
  it("AC1 — student role → not_staff, no write attempted", async () => {
    const stores = buildStores({
      roles: { "actor-1": "student" },
      policies: { "course-1": coursePolicy },
    });

    const result = await enrollStudents(stores, {
      actorUserId: "actor-1",
      courseId: "course-1",
      studentUserIds: ["student-1"],
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(stores.courseStore.findPolicyCalls).toEqual([]);
    expect(stores.enrollmentWriteStore.createCalls).toEqual([]);
  });

  it("AC2 — deleted user (getUserRole → null) → not_staff, no write attempted", async () => {
    const stores = buildStores({
      roles: {},
      policies: { "course-1": coursePolicy },
    });

    const result = await enrollStudents(stores, {
      actorUserId: "ghost-actor",
      courseId: "course-1",
      studentUserIds: ["student-1"],
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(stores.courseStore.findPolicyCalls).toEqual([]);
    expect(stores.enrollmentWriteStore.createCalls).toEqual([]);
  });

  it("AC3 — teacher NOT owning course → not_owner, no findPolicy/write", async () => {
    const stores = buildStores({
      roles: { "teacher-1": "teacher" },
      ownedBy: { "course-1": "teacher-other" },
      policies: { "course-1": coursePolicy },
    });

    const result = await enrollStudents(stores, {
      actorUserId: "teacher-1",
      courseId: "course-1",
      studentUserIds: ["student-1"],
    });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(stores.courseStore.findPolicyCalls).toEqual([]);
    expect(stores.enrollmentWriteStore.createCalls).toEqual([]);
  });

  it("AC4 — teacher owning course → proceeds to write", async () => {
    const stores = buildStores({
      roles: { "teacher-1": "teacher" },
      ownedBy: { "course-1": "teacher-1" },
      policies: { "course-1": coursePolicy },
    });

    const result = await enrollStudents(stores, {
      actorUserId: "teacher-1",
      courseId: "course-1",
      studentUserIds: ["student-1"],
    });

    expect(result).toEqual({
      ok: true,
      enrolled: ["student-1"],
      alreadyEnrolled: [],
      failed: [],
    });
  });

  it("AC5 — admin on nonexistent course (findPolicy → null) → course_not_found", async () => {
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      policies: {},
    });

    const result = await enrollStudents(stores, {
      actorUserId: "admin-1",
      courseId: "course-missing",
      studentUserIds: ["student-1"],
    });

    expect(result).toEqual({ ok: false, reason: "course_not_found" });
    expect(stores.enrollmentWriteStore.createCalls).toEqual([]);
  });
});

// ── Happy paths / bulk partitioning ──────────────────────────────────────────

describe("enrollStudents — writes", () => {
  it("AC6 — happy path single: one create → enrolled:[id]", async () => {
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      policies: { "course-1": coursePolicy },
    });

    const result = await enrollStudents(stores, {
      actorUserId: "admin-1",
      courseId: "course-1",
      studentUserIds: ["student-1"],
    });

    expect(result).toEqual({
      ok: true,
      enrolled: ["student-1"],
      alreadyEnrolled: [],
      failed: [],
    });
    expect(stores.enrollmentWriteStore.createCalls).toHaveLength(1);
    expect(stores.enrollmentWriteStore.createCalls[0].userId).toBe("student-1");
    expect(stores.enrollmentWriteStore.createCalls[0].courseId).toBe("course-1");
  });

  it("AC7 — bulk mixed: success / P2002 already-enrolled / other error failed, partitioned in order", async () => {
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      policies: { "course-1": coursePolicy },
      throwFor: {
        "student-dupe": { code: "P2002" },
        "student-bad": new Error("db down"),
      },
    });

    const result = await enrollStudents(stores, {
      actorUserId: "admin-1",
      courseId: "course-1",
      studentUserIds: ["student-ok", "student-dupe", "student-bad"],
    });

    expect(result).toEqual({
      ok: true,
      enrolled: ["student-ok"],
      alreadyEnrolled: ["student-dupe"],
      failed: ["student-bad"],
    });
    // All three creates were attempted, in input order.
    expect(stores.enrollmentWriteStore.createCalls.map((c) => c.userId)).toEqual([
      "student-ok",
      "student-dupe",
      "student-bad",
    ]);
  });

  it("AC8 — resolveEnrollmentTerms output (course default) is passed through to create()", async () => {
    const policy: CoursePolicy = {
      accessType: "duration",
      durationDays: 30,
      watchTimeCapHours: 10,
    };
    const now = new Date("2026-07-01T00:00:00.000Z");
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      policies: { "course-1": policy },
    });

    await enrollStudents(stores, {
      actorUserId: "admin-1",
      courseId: "course-1",
      studentUserIds: ["student-1"],
      now,
    });

    expect(stores.enrollmentWriteStore.createCalls).toHaveLength(1);
    const { terms } = stores.enrollmentWriteStore.createCalls[0];
    expect(terms.watchCapSeconds).toBe(10 * 3600);
    expect(terms.expiresAt).toEqual(new Date("2026-07-31T00:00:00.000Z"));
  });

  it("AC8 — override is passed through resolveEnrollmentTerms into create()", async () => {
    const policy: CoursePolicy = {
      accessType: "duration",
      durationDays: 30,
      watchTimeCapHours: 10,
    };
    const now = new Date("2026-07-01T00:00:00.000Z");
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      policies: { "course-1": policy },
    });

    await enrollStudents(stores, {
      actorUserId: "admin-1",
      courseId: "course-1",
      studentUserIds: ["student-1"],
      override: { watchTimeCapHours: null, durationDays: 7 },
      now,
    });

    expect(stores.enrollmentWriteStore.createCalls).toHaveLength(1);
    const { terms } = stores.enrollmentWriteStore.createCalls[0];
    expect(terms.watchCapSeconds).toBeNull();
    expect(terms.expiresAt).toEqual(new Date("2026-07-08T00:00:00.000Z"));
  });
});

// ── Override validation (client-supplied, untrusted) ─────────────────────────

describe("enrollStudents — override validation", () => {
  // AC9: a negative / non-finite cap or duration is rejected up front with
  // invalid_override, BEFORE any course probe or write — the guard runs after
  // authz so it never touches findPolicy/create for a bad override.
  const badOverrides: Array<[string, { watchTimeCapHours?: number | null; durationDays?: number | null }]> = [
    ["negative durationDays", { durationDays: -5 }],
    ["negative watchTimeCapHours", { watchTimeCapHours: -1 }],
    ["NaN watchTimeCapHours", { watchTimeCapHours: Number.NaN }],
    ["Infinity durationDays", { durationDays: Number.POSITIVE_INFINITY }],
  ];

  for (const [label, override] of badOverrides) {
    it(`AC9 — ${label} → invalid_override, no findPolicy/write`, async () => {
      const stores = buildStores({
        roles: { "admin-1": "admin" },
        policies: { "course-1": coursePolicy },
      });

      const result = await enrollStudents(stores, {
        actorUserId: "admin-1",
        courseId: "course-1",
        studentUserIds: ["student-1"],
        override,
      });

      expect(result).toEqual({ ok: false, reason: "invalid_override" });
      expect(stores.courseStore.findPolicyCalls).toEqual([]);
      expect(stores.enrollmentWriteStore.createCalls).toEqual([]);
    });
  }

  it("AC9 — explicit null cap/duration is valid (intentional uncapped/lifetime)", async () => {
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      policies: { "course-1": coursePolicy },
    });

    const result = await enrollStudents(stores, {
      actorUserId: "admin-1",
      courseId: "course-1",
      studentUserIds: ["student-1"],
      override: { watchTimeCapHours: null, durationDays: null },
    });

    expect(result).toEqual({
      ok: true,
      enrolled: ["student-1"],
      alreadyEnrolled: [],
      failed: [],
    });
  });

  it("AC9 — zero cap/duration is valid (boundary)", async () => {
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      policies: { "course-1": coursePolicy },
    });

    const result = await enrollStudents(stores, {
      actorUserId: "admin-1",
      courseId: "course-1",
      studentUserIds: ["student-1"],
      override: { watchTimeCapHours: 0, durationDays: 0 },
    });

    expect(result.ok).toBe(true);
  });
});
