// F11 — publish/draft access gate, dashboard side. Mocks prisma.course.findMany
// so we can assert (a) the where-clause excludes draft courses at the query
// level and (b) unpublished lessons never survive into the mapped outline
// (the real, unmocked mapRowsToOutline does that filtering — this test
// proves the wiring end-to-end, not a re-statement of course-outline-map's
// own unit tests). Mirrors the mocking idiom in ../admin/course-tree.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { findManyMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
}));

vi.mock("@/shared/db/client", () => ({
  prisma: { course: { findMany: findManyMock } },
}));

import { getMyCourses } from "./get-my-courses";

const USER_ID = "user-1";

function courseRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "course-1",
    slug: "course-slug",
    title: "Course",
    description: null,
    thumbnailUrl: null,
    contentNodes: [
      {
        id: "c1",
        parentId: null,
        order: 0,
        type: "container",
        title: "Chapter 1",
        durationSeconds: null,
        isPreview: false,
        bunnyVideoId: null,
        bunnyStatus: null,
        published: true,
        lessonProgress: [],
      },
      {
        id: "l1",
        parentId: "c1",
        order: 0,
        type: "lesson",
        title: "Released lesson",
        durationSeconds: 120,
        isPreview: false,
        bunnyVideoId: "bunny-guid",
        bunnyStatus: "finished",
        published: true,
        lessonProgress: [],
      },
    ],
    enrollments: [
      { createdAt: new Date("2026-01-01T00:00:00.000Z"), expiresAt: null },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getMyCourses", () => {
  it("queries only published courses (draft courses excluded at the query level)", async () => {
    findManyMock.mockResolvedValue([]);

    await getMyCourses(USER_ID);

    expect(findManyMock).toHaveBeenCalledTimes(1);
    const args = findManyMock.mock.calls[0][0];
    expect(args.where).toMatchObject({ published: true });
  });

  it("selects published on contentNodes so the outline mapper can filter unpublished lessons", async () => {
    findManyMock.mockResolvedValue([]);

    await getMyCourses(USER_ID);

    const args = findManyMock.mock.calls[0][0];
    expect(args.select.contentNodes.select).toMatchObject({ published: true });
  });

  it("selects expiresAt on the enrollment so expired courses can be styled (Fix 1)", async () => {
    findManyMock.mockResolvedValue([]);

    await getMyCourses(USER_ID);

    const args = findManyMock.mock.calls[0][0];
    expect(args.select.enrollments.select).toMatchObject({ expiresAt: true });
  });

  it("returns the enrollment's expiresAt alongside the mapped outline", async () => {
    const expiresAt = new Date("2026-08-01T00:00:00.000Z");
    findManyMock.mockResolvedValue([
      courseRow({ enrollments: [{ createdAt: new Date("2026-01-01T00:00:00.000Z"), expiresAt }] }),
    ]);

    const courses = await getMyCourses(USER_ID);

    expect(courses[0].expiresAt).toEqual(expiresAt);
  });

  it("returns expiresAt as null for a lifetime enrollment", async () => {
    findManyMock.mockResolvedValue([courseRow()]);

    const courses = await getMyCourses(USER_ID);

    expect(courses[0].expiresAt).toBeNull();
  });

  it("excludes unpublished lessons from the mapped outline", async () => {
    findManyMock.mockResolvedValue([
      courseRow({
        contentNodes: [
          {
            id: "c1",
            parentId: null,
            order: 0,
            type: "container",
            title: "Chapter 1",
            durationSeconds: null,
            isPreview: false,
            bunnyVideoId: null,
            bunnyStatus: null,
            published: true,
            lessonProgress: [],
          },
          {
            id: "l1",
            parentId: "c1",
            order: 0,
            type: "lesson",
            title: "Released lesson",
            durationSeconds: 120,
            isPreview: false,
            bunnyVideoId: "bunny-guid",
            bunnyStatus: "finished",
            published: true,
            lessonProgress: [],
          },
          {
            id: "l2",
            parentId: "c1",
            order: 1,
            type: "lesson",
            title: "Draft lesson",
            durationSeconds: 60,
            isPreview: false,
            bunnyVideoId: null,
            bunnyStatus: null,
            published: false,
            lessonProgress: [],
          },
        ],
      }),
    ]);

    const courses = await getMyCourses(USER_ID);

    const lessonIds = courses[0].outline.chapters.flatMap((c) =>
      c.lessons.map((l) => l.id),
    );
    expect(lessonIds).toEqual(["l1"]);
  });

  it("returns thumbnailUrl and enrolledAt alongside the mapped outline (regression)", async () => {
    findManyMock.mockResolvedValue([
      courseRow({ thumbnailUrl: "https://example.com/thumb.png" }),
    ]);

    const courses = await getMyCourses(USER_ID);

    expect(courses).toHaveLength(1);
    expect(courses[0].thumbnailUrl).toBe("https://example.com/thumb.png");
    expect(courses[0].enrolledAt).toEqual(new Date("2026-01-01T00:00:00.000Z"));
    expect(courses[0].outline.courseId).toBe("course-1");
  });
});
