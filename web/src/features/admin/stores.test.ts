// Branch B (T2) — Prisma-backed admin stores. Asserts each store method issues
// the EXACT single prisma statement (where/select/data shape) the interfaces
// in ./types require, and maps the raw row to the returned shape. Mirrors the
// mocking idiom in src/features/video-protect/stores.test.ts.

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/shared/db/client", () => ({ prisma: {} }));

import { roleStore, courseStore, enrollmentWriteStore, userStore, nodeStore } from "./stores";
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

  it("issues a single findUnique scoped by id, selecting the full course row", async () => {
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
