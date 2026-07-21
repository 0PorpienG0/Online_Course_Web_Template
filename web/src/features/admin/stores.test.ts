// Branch B (T2) — Prisma-backed admin stores. Asserts each store method issues
// the EXACT single prisma statement (where/select/data shape) the interfaces
// in ./types require, and maps the raw row to the returned shape. Mirrors the
// mocking idiom in src/features/video-protect/stores.test.ts.

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/shared/db/client", () => ({ prisma: {} }));

import {
  roleStore,
  courseStore,
  enrollmentWriteStore,
  userStore,
  nodeStore,
  chapterStore,
  lessonLookupStore,
  enrollmentListStore,
} from "./stores";
import { prisma } from "@/shared/db/client";

describe("roleStore.getUserRole", () => {
  beforeEach(() => {
    (prisma as unknown as { user: unknown }).user = {
      findUnique: vi.fn(),
    };
  });

  it("issues a single findUnique scoped by id, selecting role", async () => {
    const { user } = prisma as unknown as {
      user: { findUnique: ReturnType<typeof vi.fn> };
    };
    user.findUnique.mockResolvedValueOnce({ role: "teacher" });

    const role = await roleStore.getUserRole("user-1");

    expect(user.findUnique).toHaveBeenCalledTimes(1);
    expect(user.findUnique).toHaveBeenCalledWith({
      where: { id: "user-1" },
      select: { role: true },
    });
    expect(role).toBe("teacher");
  });

  it("missing user maps to null", async () => {
    const { user } = prisma as unknown as {
      user: { findUnique: ReturnType<typeof vi.fn> };
    };
    user.findUnique.mockResolvedValueOnce(null);

    const role = await roleStore.getUserRole("ghost");

    expect(role).toBeNull();
  });
});

describe("courseStore.isCourseTaughtBy", () => {
  beforeEach(() => {
    (prisma as unknown as { course: unknown }).course = {
      findUnique: vi.fn(),
    };
  });

  it("issues a single findUnique scoped by id, selecting teacherId, and compares", async () => {
    const { course } = prisma as unknown as {
      course: { findUnique: ReturnType<typeof vi.fn> };
    };
    course.findUnique.mockResolvedValueOnce({ teacherId: "teacher-1" });

    const taught = await courseStore.isCourseTaughtBy("course-1", "teacher-1");

    expect(course.findUnique).toHaveBeenCalledTimes(1);
    expect(course.findUnique).toHaveBeenCalledWith({
      where: { id: "course-1" },
      select: { teacherId: true },
    });
    expect(taught).toBe(true);
  });

  it("different teacher -> false", async () => {
    const { course } = prisma as unknown as {
      course: { findUnique: ReturnType<typeof vi.fn> };
    };
    course.findUnique.mockResolvedValueOnce({ teacherId: "someone-else" });

    const taught = await courseStore.isCourseTaughtBy("course-1", "teacher-1");

    expect(taught).toBe(false);
  });

  it("missing course -> false", async () => {
    const { course } = prisma as unknown as {
      course: { findUnique: ReturnType<typeof vi.fn> };
    };
    course.findUnique.mockResolvedValueOnce(null);

    const taught = await courseStore.isCourseTaughtBy("ghost", "teacher-1");

    expect(taught).toBe(false);
  });
});

describe("courseStore.findPolicy", () => {
  beforeEach(() => {
    (prisma as unknown as { course: unknown }).course = {
      findUnique: vi.fn(),
    };
  });

  it("issues a single findUnique scoped by id, selecting the policy fields", async () => {
    const { course } = prisma as unknown as {
      course: { findUnique: ReturnType<typeof vi.fn> };
    };
    const row = { accessType: "duration", durationDays: 30, watchTimeCapHours: 10 };
    course.findUnique.mockResolvedValueOnce(row);

    const policy = await courseStore.findPolicy("course-1");

    expect(course.findUnique).toHaveBeenCalledTimes(1);
    expect(course.findUnique).toHaveBeenCalledWith({
      where: { id: "course-1" },
      select: { accessType: true, durationDays: true, watchTimeCapHours: true },
    });
    expect(policy).toEqual(row);
  });

  it("missing course -> null", async () => {
    const { course } = prisma as unknown as {
      course: { findUnique: ReturnType<typeof vi.fn> };
    };
    course.findUnique.mockResolvedValueOnce(null);

    const policy = await courseStore.findPolicy("ghost");

    expect(policy).toBeNull();
  });
});

describe("courseStore.listForSelect", () => {
  beforeEach(() => {
    (prisma as unknown as { course: unknown }).course = {
      findMany: vi.fn(),
    };
  });

  it("issues a single findMany selecting id/title, ordered by title asc", async () => {
    const { course } = prisma as unknown as {
      course: { findMany: ReturnType<typeof vi.fn> };
    };
    const rows = [{ id: "c1", title: "Alpha" }, { id: "c2", title: "Beta" }];
    course.findMany.mockResolvedValueOnce(rows);

    const options = await courseStore.listForSelect();

    expect(course.findMany).toHaveBeenCalledTimes(1);
    expect(course.findMany).toHaveBeenCalledWith({
      select: { id: true, title: true },
      orderBy: { title: "asc" },
    });
    expect(options).toEqual(rows);
  });
});

const ADMIN_LIST_SELECT = {
  id: true,
  title: true,
  slug: true,
  thumbnailUrl: true,
  published: true,
  teacher: { select: { name: true } },
  _count: { select: { enrollments: true } },
  contentNodes: { where: { type: "lesson" }, select: { id: true } },
} as const;

function makeAdminListPrismaRow(
  overrides: Partial<{
    id: string;
    title: string;
    slug: string;
    thumbnailUrl: string | null;
    published: boolean;
    teacher: { name: string };
    _count: { enrollments: number };
    contentNodes: { id: string }[];
  }> = {},
) {
  return {
    id: "course-1",
    title: "Intro to React",
    slug: "intro-to-react",
    thumbnailUrl: null,
    published: true,
    teacher: { name: "ครูมานี" },
    _count: { enrollments: 12 },
    contentNodes: [{ id: "n1" }, { id: "n2" }],
    ...overrides,
  };
}

describe("courseStore.listForAdminList", () => {
  beforeEach(() => {
    (prisma as unknown as { course: unknown }).course = {
      findMany: vi.fn(),
    };
  });

  it("issues a single findMany over ALL courses (no where), ordered by title asc", async () => {
    const { course } = prisma as unknown as {
      course: { findMany: ReturnType<typeof vi.fn> };
    };
    course.findMany.mockResolvedValueOnce([makeAdminListPrismaRow()]);

    const rows = await courseStore.listForAdminList();

    expect(course.findMany).toHaveBeenCalledTimes(1);
    expect(course.findMany).toHaveBeenCalledWith({
      select: ADMIN_LIST_SELECT,
      orderBy: { title: "asc" },
    });
    // Reshaped through toAdminCourseListRow, not the raw Prisma row: teacher
    // name lifted, _count unwrapped, contentNodes counted by length.
    expect(rows).toEqual([
      {
        id: "course-1",
        title: "Intro to React",
        slug: "intro-to-react",
        thumbnailUrl: null,
        published: true,
        teacherName: "ครูมานี",
        lessonCount: 2,
        enrollmentCount: 12,
      },
    ]);
  });

  it("passes through zero lessons/enrollments unchanged", async () => {
    const { course } = prisma as unknown as {
      course: { findMany: ReturnType<typeof vi.fn> };
    };
    course.findMany.mockResolvedValueOnce([
      makeAdminListPrismaRow({ contentNodes: [], _count: { enrollments: 0 } }),
    ]);

    const rows = await courseStore.listForAdminList();

    expect(rows[0]).toMatchObject({ lessonCount: 0, enrollmentCount: 0 });
  });
});

describe("courseStore.listOwnedForAdminList", () => {
  beforeEach(() => {
    (prisma as unknown as { course: unknown }).course = {
      findMany: vi.fn(),
    };
  });

  it("scopes findMany to the given teacherId, same select/order as the admin list", async () => {
    const { course } = prisma as unknown as {
      course: { findMany: ReturnType<typeof vi.fn> };
    };
    course.findMany.mockResolvedValueOnce([makeAdminListPrismaRow({ id: "course-2" })]);

    const rows = await courseStore.listOwnedForAdminList("teacher-1");

    expect(course.findMany).toHaveBeenCalledTimes(1);
    expect(course.findMany).toHaveBeenCalledWith({
      where: { teacherId: "teacher-1" },
      select: ADMIN_LIST_SELECT,
      orderBy: { title: "asc" },
    });
    expect(rows[0]).toMatchObject({ id: "course-2" });
  });

  it("does not scope the ALL-courses variant by teacherId (admin vs teacher must stay distinguishable)", async () => {
    const { course } = prisma as unknown as {
      course: { findMany: ReturnType<typeof vi.fn> };
    };
    course.findMany.mockResolvedValueOnce([]);

    await courseStore.listForAdminList();

    const call = course.findMany.mock.calls[0][0];
    expect(call).not.toHaveProperty("where");
  });
});

describe("courseStore.createCourse", () => {
  beforeEach(() => {
    (prisma as unknown as { course: unknown }).course = {
      create: vi.fn(),
    };
  });

  it("issues a single create with the exact data shape and returns {id, slug}", async () => {
    const { course } = prisma as unknown as {
      course: { create: ReturnType<typeof vi.fn> };
    };
    course.create.mockResolvedValueOnce({ id: "course-1", slug: "intro-to-react" });

    const result = await courseStore.createCourse({
      title: "Intro to React",
      description: "Learn React",
      slug: "intro-to-react",
      teacherId: "teacher-1",
      accessType: "lifetime",
      durationDays: null,
      watchTimeCapHours: null,
    });

    expect(course.create).toHaveBeenCalledTimes(1);
    expect(course.create).toHaveBeenCalledWith({
      data: {
        title: "Intro to React",
        description: "Learn React",
        slug: "intro-to-react",
        teacherId: "teacher-1",
        accessType: "lifetime",
        durationDays: null,
        watchTimeCapHours: null,
      },
      select: { id: true, slug: true },
    });
    expect(result).toEqual({ id: "course-1", slug: "intro-to-react" });
  });

  it("propagates a P2002 unique-violation rejection (no catch)", async () => {
    const { course } = prisma as unknown as {
      course: { create: ReturnType<typeof vi.fn> };
    };
    const p2002 = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    course.create.mockRejectedValueOnce(p2002);

    await expect(
      courseStore.createCourse({
        title: "Intro to React",
        slug: "intro-to-react",
        teacherId: "teacher-1",
        accessType: "lifetime",
      }),
    ).rejects.toBe(p2002);
  });
});

describe("courseStore.findById", () => {
  beforeEach(() => {
    (prisma as unknown as { course: unknown }).course = {
      findUnique: vi.fn(),
    };
  });

  it("issues a single findUnique scoped by id, selecting the full course row (incl. published)", async () => {
    const { course } = prisma as unknown as {
      course: { findUnique: ReturnType<typeof vi.fn> };
    };
    const row = {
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
    course.findUnique.mockResolvedValueOnce(row);

    const result = await courseStore.findById("course-1");

    expect(course.findUnique).toHaveBeenCalledTimes(1);
    expect(course.findUnique).toHaveBeenCalledWith({
      where: { id: "course-1" },
      select: {
        id: true,
        title: true,
        description: true,
        slug: true,
        thumbnailUrl: true,
        priceTHB: true,
        teacherId: true,
        accessType: true,
        durationDays: true,
        watchTimeCapHours: true,
        published: true,
      },
    });
    expect(result).toEqual(row);
  });

  it("missing course -> null", async () => {
    const { course } = prisma as unknown as {
      course: { findUnique: ReturnType<typeof vi.fn> };
    };
    course.findUnique.mockResolvedValueOnce(null);

    const result = await courseStore.findById("ghost");

    expect(result).toBeNull();
  });
});

describe("courseStore.updateMeta", () => {
  beforeEach(() => {
    (prisma as unknown as { course: unknown }).course = {
      update: vi.fn(),
    };
  });

  it("issues a single update scoped by id with the patch as data", async () => {
    const { course } = prisma as unknown as {
      course: { update: ReturnType<typeof vi.fn> };
    };
    course.update.mockResolvedValueOnce({});

    await courseStore.updateMeta("course-1", { title: "New Title" });

    expect(course.update).toHaveBeenCalledTimes(1);
    expect(course.update).toHaveBeenCalledWith({
      where: { id: "course-1" },
      data: { title: "New Title" },
    });
  });
});

describe("courseStore.deleteCourse", () => {
  beforeEach(() => {
    (prisma as unknown as { course: unknown }).course = {
      delete: vi.fn(),
    };
  });

  it("issues a single delete scoped by id", async () => {
    const { course } = prisma as unknown as {
      course: { delete: ReturnType<typeof vi.fn> };
    };
    course.delete.mockResolvedValueOnce({});

    await courseStore.deleteCourse("course-1");

    expect(course.delete).toHaveBeenCalledTimes(1);
    expect(course.delete).toHaveBeenCalledWith({ where: { id: "course-1" } });
  });
});

// F11 — publish/draft toggle.
describe("courseStore.setCoursePublished", () => {
  beforeEach(() => {
    (prisma as unknown as { course: unknown }).course = {
      update: vi.fn(),
    };
  });

  it("issues a single update scoped by id, setting published", async () => {
    const { course } = prisma as unknown as {
      course: { update: ReturnType<typeof vi.fn> };
    };
    course.update.mockResolvedValueOnce({});

    await courseStore.setCoursePublished("course-1", true);

    expect(course.update).toHaveBeenCalledTimes(1);
    expect(course.update).toHaveBeenCalledWith({
      where: { id: "course-1" },
      data: { published: true },
    });
  });
});

describe("courseStore.countEnrollments", () => {
  beforeEach(() => {
    (prisma as unknown as { enrollment: unknown }).enrollment = {
      count: vi.fn(),
    };
  });

  it("issues a single count scoped by courseId", async () => {
    const { enrollment } = prisma as unknown as {
      enrollment: { count: ReturnType<typeof vi.fn> };
    };
    enrollment.count.mockResolvedValueOnce(3);

    const count = await courseStore.countEnrollments("course-1");

    expect(enrollment.count).toHaveBeenCalledTimes(1);
    expect(enrollment.count).toHaveBeenCalledWith({ where: { courseId: "course-1" } });
    expect(count).toBe(3);
  });
});

describe("enrollmentWriteStore.create", () => {
  beforeEach(() => {
    (prisma as unknown as { enrollment: unknown }).enrollment = {
      create: vi.fn(async () => ({})),
    };
  });

  it("issues a single create with the exact data shape", async () => {
    const { enrollment } = prisma as unknown as {
      enrollment: { create: ReturnType<typeof vi.fn> };
    };
    const expiresAt = new Date("2026-08-01T00:00:00.000Z");

    await enrollmentWriteStore.create("user-1", "course-1", {
      watchCapSeconds: 36000,
      expiresAt,
    });

    expect(enrollment.create).toHaveBeenCalledTimes(1);
    expect(enrollment.create).toHaveBeenCalledWith({
      data: {
        userId: "user-1",
        courseId: "course-1",
        watchCapSeconds: 36000,
        expiresAt,
      },
    });
  });

  it("propagates a P2002 unique-violation rejection (no catch)", async () => {
    const { enrollment } = prisma as unknown as {
      enrollment: { create: ReturnType<typeof vi.fn> };
    };
    const p2002 = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    enrollment.create.mockRejectedValueOnce(p2002);

    await expect(
      enrollmentWriteStore.create("user-1", "course-1", {
        watchCapSeconds: null,
        expiresAt: null,
      }),
    ).rejects.toBe(p2002);
  });
});

describe("enrollmentWriteStore.deleteByUserCourse", () => {
  beforeEach(() => {
    (prisma as unknown as { enrollment: unknown }).enrollment = {
      deleteMany: vi.fn(),
    };
  });

  it("issues a single deleteMany scoped by userId/courseId and returns the count", async () => {
    const { enrollment } = prisma as unknown as {
      enrollment: { deleteMany: ReturnType<typeof vi.fn> };
    };
    enrollment.deleteMany.mockResolvedValueOnce({ count: 1 });

    const count = await enrollmentWriteStore.deleteByUserCourse("user-1", "course-1");

    expect(enrollment.deleteMany).toHaveBeenCalledTimes(1);
    expect(enrollment.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-1", courseId: "course-1" },
    });
    expect(count).toBe(1);
  });

  it("idempotent no-op returns 0", async () => {
    const { enrollment } = prisma as unknown as {
      enrollment: { deleteMany: ReturnType<typeof vi.fn> };
    };
    enrollment.deleteMany.mockResolvedValueOnce({ count: 0 });

    const count = await enrollmentWriteStore.deleteByUserCourse("user-1", "course-1");

    expect(count).toBe(0);
  });
});

describe("userStore.search", () => {
  beforeEach(() => {
    (prisma as unknown as { user: unknown }).user = {
      findMany: vi.fn(),
    };
  });

  it("issues a single findMany with case-insensitive OR name/email contains, default limit 20", async () => {
    const { user } = prisma as unknown as {
      user: { findMany: ReturnType<typeof vi.fn> };
    };
    const rows = [{ id: "u1", name: "Ada", email: "ada@example.com" }];
    user.findMany.mockResolvedValueOnce(rows);

    const results = await userStore.search("ada");

    expect(user.findMany).toHaveBeenCalledTimes(1);
    expect(user.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { name: { contains: "ada", mode: "insensitive" } },
          { email: { contains: "ada", mode: "insensitive" } },
        ],
      },
      select: { id: true, name: true, email: true },
      take: 20,
      orderBy: { name: "asc" },
    });
    expect(results).toEqual(rows);
  });

  it("honors an explicit limit override", async () => {
    const { user } = prisma as unknown as {
      user: { findMany: ReturnType<typeof vi.fn> };
    };
    user.findMany.mockResolvedValueOnce([]);

    await userStore.search("ada", 5);

    expect(user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 5 }),
    );
  });
});

describe("userStore.listTeachers", () => {
  beforeEach(() => {
    (prisma as unknown as { user: unknown }).user = {
      findMany: vi.fn(),
    };
  });

  it("issues a single findMany scoped to role in [teacher, admin], ordered by name asc", async () => {
    const { user } = prisma as unknown as {
      user: { findMany: ReturnType<typeof vi.fn> };
    };
    const rows = [{ id: "t1", name: "Ada", email: "ada@example.com" }];
    user.findMany.mockResolvedValueOnce(rows);

    const teachers = await userStore.listTeachers();

    expect(user.findMany).toHaveBeenCalledTimes(1);
    expect(user.findMany).toHaveBeenCalledWith({
      where: { role: { in: ["teacher", "admin"] } },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    });
    expect(teachers).toEqual(rows);
  });
});

// ---------------------------------------------------------------------------
// T4 (PR-3A) — LessonVideoStore: attach/update a lesson's Bunny video fields.
// ---------------------------------------------------------------------------

describe("nodeStore.setBunnyGuid", () => {
  beforeEach(() => {
    (prisma as unknown as { contentNode: unknown }).contentNode = {
      update: vi.fn(),
    };
  });

  it("issues a single update scoped by id, setting bunnyVideoId", async () => {
    const { contentNode } = prisma as unknown as {
      contentNode: { update: ReturnType<typeof vi.fn> };
    };
    contentNode.update.mockResolvedValueOnce({});

    await nodeStore.setBunnyGuid("node-1", "bunny-guid-1");

    expect(contentNode.update).toHaveBeenCalledTimes(1);
    expect(contentNode.update).toHaveBeenCalledWith({
      where: { id: "node-1" },
      data: { bunnyVideoId: "bunny-guid-1" },
    });
  });
});

describe("nodeStore.setBunnyStatus", () => {
  beforeEach(() => {
    (prisma as unknown as { contentNode: unknown }).contentNode = {
      update: vi.fn(),
    };
  });

  it("issues a single update scoped by id, setting bunnyStatus", async () => {
    const { contentNode } = prisma as unknown as {
      contentNode: { update: ReturnType<typeof vi.fn> };
    };
    contentNode.update.mockResolvedValueOnce({});

    await nodeStore.setBunnyStatus("node-1", "finished");

    expect(contentNode.update).toHaveBeenCalledTimes(1);
    expect(contentNode.update).toHaveBeenCalledWith({
      where: { id: "node-1" },
      data: { bunnyStatus: "finished" },
    });
  });
});

describe("nodeStore.backfillDuration", () => {
  beforeEach(() => {
    (prisma as unknown as { contentNode: unknown }).contentNode = {
      update: vi.fn(),
    };
  });

  it("issues a single update scoped by id, setting durationSeconds", async () => {
    const { contentNode } = prisma as unknown as {
      contentNode: { update: ReturnType<typeof vi.fn> };
    };
    contentNode.update.mockResolvedValueOnce({});

    await nodeStore.backfillDuration("node-1", 342);

    expect(contentNode.update).toHaveBeenCalledTimes(1);
    expect(contentNode.update).toHaveBeenCalledWith({
      where: { id: "node-1" },
      data: { durationSeconds: 342 },
    });
  });
});

describe("nodeStore.clearVideo", () => {
  beforeEach(() => {
    (prisma as unknown as { contentNode: unknown }).contentNode = {
      update: vi.fn(),
    };
  });

  it("issues a single update scoped by id, nulling bunnyVideoId and bunnyStatus", async () => {
    const { contentNode } = prisma as unknown as {
      contentNode: { update: ReturnType<typeof vi.fn> };
    };
    contentNode.update.mockResolvedValueOnce({});

    await nodeStore.clearVideo("node-1");

    expect(contentNode.update).toHaveBeenCalledTimes(1);
    expect(contentNode.update).toHaveBeenCalledWith({
      where: { id: "node-1" },
      data: { bunnyVideoId: null, bunnyStatus: null },
    });
  });
});

describe("nodeStore.getVideoRef", () => {
  beforeEach(() => {
    (prisma as unknown as { contentNode: unknown }).contentNode = {
      findUnique: vi.fn(),
    };
  });

  it("issues a single findUnique scoped by id, selecting courseId/type/bunnyVideoId/bunnyStatus", async () => {
    const { contentNode } = prisma as unknown as {
      contentNode: { findUnique: ReturnType<typeof vi.fn> };
    };
    contentNode.findUnique.mockResolvedValueOnce({
      courseId: "course-1",
      type: "lesson",
      bunnyVideoId: "bunny-guid-1",
      bunnyStatus: "processing",
    });

    const ref = await nodeStore.getVideoRef("node-1");

    expect(contentNode.findUnique).toHaveBeenCalledTimes(1);
    expect(contentNode.findUnique).toHaveBeenCalledWith({
      where: { id: "node-1" },
      select: {
        courseId: true,
        type: true,
        bunnyVideoId: true,
        bunnyStatus: true,
        bunnyUploadExpiresAt: true,
      },
    });
    expect(ref).toEqual({
      courseId: "course-1",
      type: "lesson",
      bunnyVideoId: "bunny-guid-1",
      bunnyStatus: "processing",
    });
  });

  it("missing node -> null", async () => {
    const { contentNode } = prisma as unknown as {
      contentNode: { findUnique: ReturnType<typeof vi.fn> };
    };
    contentNode.findUnique.mockResolvedValueOnce(null);

    const ref = await nodeStore.getVideoRef("ghost");

    expect(ref).toBeNull();
  });
});

// F11 — publish/draft toggle.
describe("nodeStore.setNodePublished", () => {
  beforeEach(() => {
    (prisma as unknown as { contentNode: unknown }).contentNode = {
      update: vi.fn(),
    };
  });

  it("issues a single update scoped by id, setting published", async () => {
    const { contentNode } = prisma as unknown as {
      contentNode: { update: ReturnType<typeof vi.fn> };
    };
    contentNode.update.mockResolvedValueOnce({});

    await nodeStore.setNodePublished("node-1", false);

    expect(contentNode.update).toHaveBeenCalledTimes(1);
    expect(contentNode.update).toHaveBeenCalledWith({
      where: { id: "node-1" },
      data: { published: false },
    });
  });
});

describe("nodeStore.setUploadDeadline", () => {
  beforeEach(() => {
    (prisma as unknown as { contentNode: unknown }).contentNode = {
      update: vi.fn(),
    };
  });

  it("issues a single update scoped by id, setting bunnyUploadExpiresAt", async () => {
    const { contentNode } = prisma as unknown as {
      contentNode: { update: ReturnType<typeof vi.fn> };
    };
    contentNode.update.mockResolvedValueOnce({});
    const deadline = new Date("2026-07-07T00:00:00.000Z");

    await nodeStore.setUploadDeadline("node-1", deadline);

    expect(contentNode.update).toHaveBeenCalledTimes(1);
    expect(contentNode.update).toHaveBeenCalledWith({
      where: { id: "node-1" },
      data: { bunnyUploadExpiresAt: deadline },
    });
  });
});

// ---------------------------------------------------------------------------
// Chapter creation tool PR-A (T2) — ChapterStore + LessonLookupStore. Asserts
// the exact single prisma statement each method issues, and (createChapter/
// moveChapter) that a P2002 rejection PROPAGATES — proving the try/catch lives
// in chapter-core, not the store.
// ---------------------------------------------------------------------------

describe("chapterStore.findChapterById", () => {
  beforeEach(() => {
    (prisma as unknown as { chapter: unknown }).chapter = {
      findUnique: vi.fn(),
    };
  });

  it("issues a single findUnique scoped by id, selecting id/lessonId/startSeconds/title", async () => {
    const { chapter } = prisma as unknown as {
      chapter: { findUnique: ReturnType<typeof vi.fn> };
    };
    const row = { id: "chap-1", lessonId: "lesson-1", startSeconds: 42, title: "Intro" };
    chapter.findUnique.mockResolvedValueOnce(row);

    const result = await chapterStore.findChapterById("chap-1");

    expect(chapter.findUnique).toHaveBeenCalledTimes(1);
    expect(chapter.findUnique).toHaveBeenCalledWith({
      where: { id: "chap-1" },
      select: { id: true, lessonId: true, startSeconds: true, title: true },
    });
    expect(result).toEqual(row);
  });

  it("missing chapter -> null", async () => {
    const { chapter } = prisma as unknown as {
      chapter: { findUnique: ReturnType<typeof vi.fn> };
    };
    chapter.findUnique.mockResolvedValueOnce(null);

    const result = await chapterStore.findChapterById("ghost");

    expect(result).toBeNull();
  });
});

describe("chapterStore.listByLesson", () => {
  beforeEach(() => {
    (prisma as unknown as { chapter: unknown }).chapter = {
      findMany: vi.fn(),
    };
  });

  it("issues a single findMany scoped by lessonId, ordered by startSeconds asc", async () => {
    const { chapter } = prisma as unknown as {
      chapter: { findMany: ReturnType<typeof vi.fn> };
    };
    const rows = [
      { id: "chap-1", lessonId: "lesson-1", startSeconds: 0, title: "Intro" },
      { id: "chap-2", lessonId: "lesson-1", startSeconds: 90, title: "Deep dive" },
    ];
    chapter.findMany.mockResolvedValueOnce(rows);

    const result = await chapterStore.listByLesson("lesson-1");

    expect(chapter.findMany).toHaveBeenCalledTimes(1);
    expect(chapter.findMany).toHaveBeenCalledWith({
      where: { lessonId: "lesson-1" },
      select: { id: true, lessonId: true, startSeconds: true, title: true },
      orderBy: { startSeconds: "asc" },
    });
    expect(result).toEqual(rows);
  });
});

describe("chapterStore.createChapter", () => {
  beforeEach(() => {
    (prisma as unknown as { chapter: unknown }).chapter = {
      create: vi.fn(),
    };
  });

  it("issues a single create with the exact data shape and returns {id}", async () => {
    const { chapter } = prisma as unknown as {
      chapter: { create: ReturnType<typeof vi.fn> };
    };
    chapter.create.mockResolvedValueOnce({ id: "chap-1" });

    const result = await chapterStore.createChapter({
      lessonId: "lesson-1",
      startSeconds: 42,
      title: "Intro",
    });

    expect(chapter.create).toHaveBeenCalledTimes(1);
    expect(chapter.create).toHaveBeenCalledWith({
      data: { lessonId: "lesson-1", startSeconds: 42, title: "Intro" },
      select: { id: true },
    });
    expect(result).toEqual({ id: "chap-1" });
  });

  it("propagates a P2002 unique-violation rejection (no catch — core maps it)", async () => {
    const { chapter } = prisma as unknown as {
      chapter: { create: ReturnType<typeof vi.fn> };
    };
    const p2002 = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    chapter.create.mockRejectedValueOnce(p2002);

    await expect(
      chapterStore.createChapter({ lessonId: "lesson-1", startSeconds: 42, title: "Intro" }),
    ).rejects.toBe(p2002);
  });
});

describe("chapterStore.updateTitle", () => {
  beforeEach(() => {
    (prisma as unknown as { chapter: unknown }).chapter = {
      update: vi.fn(),
    };
  });

  it("issues a single update scoped by id, setting title", async () => {
    const { chapter } = prisma as unknown as {
      chapter: { update: ReturnType<typeof vi.fn> };
    };
    chapter.update.mockResolvedValueOnce({});

    await chapterStore.updateTitle("chap-1", "New Title");

    expect(chapter.update).toHaveBeenCalledTimes(1);
    expect(chapter.update).toHaveBeenCalledWith({
      where: { id: "chap-1" },
      data: { title: "New Title" },
    });
  });
});

describe("chapterStore.moveChapter", () => {
  beforeEach(() => {
    (prisma as unknown as { chapter: unknown }).chapter = {
      update: vi.fn(),
    };
  });

  it("issues a single update scoped by id, setting startSeconds", async () => {
    const { chapter } = prisma as unknown as {
      chapter: { update: ReturnType<typeof vi.fn> };
    };
    chapter.update.mockResolvedValueOnce({});

    await chapterStore.moveChapter("chap-1", 120);

    expect(chapter.update).toHaveBeenCalledTimes(1);
    expect(chapter.update).toHaveBeenCalledWith({
      where: { id: "chap-1" },
      data: { startSeconds: 120 },
    });
  });

  it("propagates a P2002 unique-violation rejection (no catch — core maps it)", async () => {
    const { chapter } = prisma as unknown as {
      chapter: { update: ReturnType<typeof vi.fn> };
    };
    const p2002 = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    chapter.update.mockRejectedValueOnce(p2002);

    await expect(chapterStore.moveChapter("chap-1", 120)).rejects.toBe(p2002);
  });
});

describe("chapterStore.deleteChapter", () => {
  beforeEach(() => {
    (prisma as unknown as { chapter: unknown }).chapter = {
      delete: vi.fn(),
    };
  });

  it("issues a single delete scoped by id", async () => {
    const { chapter } = prisma as unknown as {
      chapter: { delete: ReturnType<typeof vi.fn> };
    };
    chapter.delete.mockResolvedValueOnce({});

    await chapterStore.deleteChapter("chap-1");

    expect(chapter.delete).toHaveBeenCalledTimes(1);
    expect(chapter.delete).toHaveBeenCalledWith({ where: { id: "chap-1" } });
  });
});

describe("lessonLookupStore.findLessonForChapter", () => {
  beforeEach(() => {
    (prisma as unknown as { contentNode: unknown }).contentNode = {
      findUnique: vi.fn(),
    };
  });

  it("issues a single findUnique scoped by id, selecting id/courseId/type/durationSeconds", async () => {
    const { contentNode } = prisma as unknown as {
      contentNode: { findUnique: ReturnType<typeof vi.fn> };
    };
    const row = { id: "lesson-1", courseId: "course-1", type: "lesson", durationSeconds: 600 };
    contentNode.findUnique.mockResolvedValueOnce(row);

    const result = await lessonLookupStore.findLessonForChapter("lesson-1");

    expect(contentNode.findUnique).toHaveBeenCalledTimes(1);
    expect(contentNode.findUnique).toHaveBeenCalledWith({
      where: { id: "lesson-1" },
      select: { id: true, courseId: true, type: true, durationSeconds: true },
    });
    expect(result).toEqual(row);
  });

  it("missing lesson -> null", async () => {
    const { contentNode } = prisma as unknown as {
      contentNode: { findUnique: ReturnType<typeof vi.fn> };
    };
    contentNode.findUnique.mockResolvedValueOnce(null);

    const result = await lessonLookupStore.findLessonForChapter("ghost");

    expect(result).toBeNull();
  });
});

// F3 — per-course student roster read. Mirrors leaseListStore.list's
// join+reshape pattern (select userId/createdAt/expiresAt/watchSecondsUsed/
// watchCapSeconds + user:{name,email}, then flatten into CourseStudentRow).
describe("enrollmentListStore.listStudentsInCourse", () => {
  beforeEach(() => {
    (prisma as unknown as { enrollment: unknown }).enrollment = {
      findMany: vi.fn(),
    };
  });

  it("issues a single findMany scoped by courseId, selecting the roster fields + user join, and reshapes to a flat row", async () => {
    const { enrollment } = prisma as unknown as {
      enrollment: { findMany: ReturnType<typeof vi.fn> };
    };
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const expiresAt = new Date("2026-08-01T00:00:00.000Z");
    enrollment.findMany.mockResolvedValueOnce([
      {
        userId: "student-1",
        createdAt,
        expiresAt,
        watchSecondsUsed: 120,
        watchCapSeconds: 36000,
        user: { name: "Alice", email: "alice@example.com" },
      },
    ]);

    const rows = await enrollmentListStore.listStudentsInCourse("course-1");

    expect(enrollment.findMany).toHaveBeenCalledTimes(1);
    expect(enrollment.findMany).toHaveBeenCalledWith({
      where: { courseId: "course-1" },
      select: {
        userId: true,
        createdAt: true,
        expiresAt: true,
        watchSecondsUsed: true,
        watchCapSeconds: true,
        user: { select: { name: true, email: true } },
      },
    });
    expect(rows).toEqual([
      {
        userId: "student-1",
        name: "Alice",
        email: "alice@example.com",
        enrolledAt: createdAt,
        expiresAt,
        watchSecondsUsed: 120,
        watchCapSeconds: 36000,
      },
    ]);
  });

  it("no enrollments -> []", async () => {
    const { enrollment } = prisma as unknown as {
      enrollment: { findMany: ReturnType<typeof vi.fn> };
    };
    enrollment.findMany.mockResolvedValueOnce([]);

    const rows = await enrollmentListStore.listStudentsInCourse("course-1");

    expect(rows).toEqual([]);
  });
});
