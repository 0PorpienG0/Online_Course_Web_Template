import { describe, it, expect } from "vitest";
import {
  previewCourse,
  resolveIsPreviewer,
  type PreviewStores,
  type PreviewCourseStore,
  type PreviewRoleStores,
} from "./preview-core";
import type { RoleStore, EnrollmentWriteStore, Role, EnrollmentTerms } from "./types";

// F3 — preview-as-student pure core tests. Pure orchestration: injected
// fakes for RoleStore / PreviewCourseStore / EnrollmentWriteStore, no
// Prisma, no "use server". Mirrors enroll-core.test.ts's fake-store style.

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
  slugs?: Record<string, string | null>; // courseId -> slug (null/missing = not found)
}

function makeCourseStore(opts: FakeCourseStoreOptions): PreviewCourseStore & {
  isCourseTaughtByCalls: Array<{ courseId: string; userId: string }>;
  findByIdCalls: string[];
} {
  const isCourseTaughtByCalls: Array<{ courseId: string; userId: string }> = [];
  const findByIdCalls: string[] = [];
  return {
    isCourseTaughtByCalls,
    findByIdCalls,
    async isCourseTaughtBy(courseId: string, userId: string) {
      isCourseTaughtByCalls.push({ courseId, userId });
      return opts.ownedBy?.[courseId] === userId;
    },
    async findById(id: string) {
      findByIdCalls.push(id);
      const slug = opts.slugs?.[id];
      return slug ? { slug } : null;
    },
  };
}

interface CreateCall {
  userId: string;
  courseId: string;
  terms: EnrollmentTerms;
}

function makeEnrollmentWriteStore(
  throwFor: Record<string, unknown> = {},
): EnrollmentWriteStore & { createCalls: CreateCall[] } {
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

function buildStores(input: {
  roles: Record<string, Role | null>;
  ownedBy?: Record<string, string>;
  slugs?: Record<string, string | null>;
  throwFor?: Record<string, unknown>;
}): PreviewStores & {
  courseStore: ReturnType<typeof makeCourseStore>;
  enrollmentWriteStore: ReturnType<typeof makeEnrollmentWriteStore>;
} {
  const roleStore = makeRoleStore(input.roles);
  const courseStore = makeCourseStore({ ownedBy: input.ownedBy, slugs: input.slugs });
  const enrollmentWriteStore = makeEnrollmentWriteStore(input.throwFor);
  return { roleStore, courseStore, enrollmentWriteStore };
}

// ── previewCourse ────────────────────────────────────────────────────────────

describe("previewCourse — authorization gate", () => {
  it("admin previewer (even on a course they don't teach) → creates uncapped/no-expiry enrollment, returns ok+slug", async () => {
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      slugs: { "course-1": "my-course" },
    });

    const result = await previewCourse(stores, {
      actorUserId: "admin-1",
      courseId: "course-1",
    });

    expect(result).toEqual({ ok: true, slug: "my-course" });
    expect(stores.enrollmentWriteStore.createCalls).toEqual([
      {
        userId: "admin-1",
        courseId: "course-1",
        terms: { watchCapSeconds: null, expiresAt: null },
      },
    ]);
  });

  it("owner-teacher → creates uncapped/no-expiry enrollment, returns ok+slug", async () => {
    const stores = buildStores({
      roles: { "teacher-1": "teacher" },
      ownedBy: { "course-1": "teacher-1" },
      slugs: { "course-1": "my-course" },
    });

    const result = await previewCourse(stores, {
      actorUserId: "teacher-1",
      courseId: "course-1",
    });

    expect(result).toEqual({ ok: true, slug: "my-course" });
    expect(stores.enrollmentWriteStore.createCalls).toHaveLength(1);
    expect(stores.enrollmentWriteStore.createCalls[0]).toEqual({
      userId: "teacher-1",
      courseId: "course-1",
      terms: { watchCapSeconds: null, expiresAt: null },
    });
  });

  it("non-owner teacher → refused (not_owner), no findById/create", async () => {
    const stores = buildStores({
      roles: { "teacher-1": "teacher" },
      ownedBy: { "course-1": "teacher-other" },
      slugs: { "course-1": "my-course" },
    });

    const result = await previewCourse(stores, {
      actorUserId: "teacher-1",
      courseId: "course-1",
    });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(stores.courseStore.findByIdCalls).toEqual([]);
    expect(stores.enrollmentWriteStore.createCalls).toEqual([]);
  });

  it("student → refused (not_staff), no findById/create", async () => {
    const stores = buildStores({
      roles: { "student-1": "student" },
      slugs: { "course-1": "my-course" },
    });

    const result = await previewCourse(stores, {
      actorUserId: "student-1",
      courseId: "course-1",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(stores.courseStore.findByIdCalls).toEqual([]);
    expect(stores.enrollmentWriteStore.createCalls).toEqual([]);
  });

  it("deleted user (getUserRole → null) → refused (not_staff), no findById/create", async () => {
    const stores = buildStores({
      roles: {},
      slugs: { "course-1": "my-course" },
    });

    const result = await previewCourse(stores, {
      actorUserId: "ghost-actor",
      courseId: "course-1",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(stores.courseStore.findByIdCalls).toEqual([]);
    expect(stores.enrollmentWriteStore.createCalls).toEqual([]);
  });

  it("admin on a nonexistent course (findById → null) → course_not_found, no create", async () => {
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      slugs: {},
    });

    const result = await previewCourse(stores, {
      actorUserId: "admin-1",
      courseId: "course-missing",
    });

    expect(result).toEqual({ ok: false, reason: "course_not_found" });
    expect(stores.enrollmentWriteStore.createCalls).toEqual([]);
  });

  it("already-enrolled (create throws P2002) → still ok:true with slug (idempotent)", async () => {
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      slugs: { "course-1": "my-course" },
      throwFor: { "admin-1": { code: "P2002" } },
    });

    const result = await previewCourse(stores, {
      actorUserId: "admin-1",
      courseId: "course-1",
    });

    expect(result).toEqual({ ok: true, slug: "my-course" });
  });

  it("a non-P2002 create error is NOT swallowed — rethrown", async () => {
    const stores = buildStores({
      roles: { "admin-1": "admin" },
      slugs: { "course-1": "my-course" },
      throwFor: { "admin-1": new Error("db down") },
    });

    await expect(
      previewCourse(stores, { actorUserId: "admin-1", courseId: "course-1" }),
    ).rejects.toThrow("db down");
  });
});

// ── resolveIsPreviewer ───────────────────────────────────────────────────────

function makeRoleOnlyStores(input: {
  roles: Record<string, Role | null>;
  ownedBy?: Record<string, string>;
}): PreviewRoleStores & {
  isCourseTaughtByCalls: Array<{ courseId: string; userId: string }>;
} {
  const isCourseTaughtByCalls: Array<{ courseId: string; userId: string }> = [];
  const roleStore = makeRoleStore(input.roles);
  const courseStore = {
    async isCourseTaughtBy(courseId: string, userId: string) {
      isCourseTaughtByCalls.push({ courseId, userId });
      return input.ownedBy?.[courseId] === userId;
    },
  };
  return { roleStore, courseStore, isCourseTaughtByCalls };
}

describe("resolveIsPreviewer", () => {
  it("admin → true, without ever probing course ownership", async () => {
    const stores = makeRoleOnlyStores({ roles: { "admin-1": "admin" } });

    const result = await resolveIsPreviewer(stores, "admin-1", "course-1");

    expect(result).toBe(true);
    expect(stores.isCourseTaughtByCalls).toEqual([]);
  });

  it("owning teacher → true", async () => {
    const stores = makeRoleOnlyStores({
      roles: { "teacher-1": "teacher" },
      ownedBy: { "course-1": "teacher-1" },
    });

    const result = await resolveIsPreviewer(stores, "teacher-1", "course-1");

    expect(result).toBe(true);
  });

  it("non-owning teacher → false", async () => {
    const stores = makeRoleOnlyStores({
      roles: { "teacher-1": "teacher" },
      ownedBy: { "course-1": "teacher-other" },
    });

    const result = await resolveIsPreviewer(stores, "teacher-1", "course-1");

    expect(result).toBe(false);
  });

  it("student → false", async () => {
    const stores = makeRoleOnlyStores({ roles: { "student-1": "student" } });

    const result = await resolveIsPreviewer(stores, "student-1", "course-1");

    expect(result).toBe(false);
  });

  it("deleted user (null role) → false", async () => {
    const stores = makeRoleOnlyStores({ roles: {} });

    const result = await resolveIsPreviewer(stores, "ghost", "course-1");

    expect(result).toBe(false);
  });
});
