import { describe, expect, it } from "vitest";

import {
  mapRowsToOutline,
  type OutlineCourseRow,
  type OutlineNodeRow,
} from "./course-outline-map";

function makeNode(overrides: Partial<OutlineNodeRow> = {}): OutlineNodeRow {
  return {
    id: "node-1",
    parentId: null,
    order: 0,
    type: "container",
    title: "Node",
    durationSeconds: null,
    isPreview: false,
    bunnyVideoId: "bunny-demo",
    bunnyStatus: "finished",
    published: true,
    lessonProgress: [],
    ...overrides,
  };
}

function makeCourse(overrides: Partial<OutlineCourseRow> = {}): OutlineCourseRow {
  return {
    id: "course-1",
    slug: "course-slug",
    title: "Course",
    description: null,
    contentNodes: [],
    ...overrides,
  };
}

describe("mapRowsToOutline", () => {
  it("maps course fields directly onto the outline", () => {
    const course = makeCourse({
      id: "course-1",
      slug: "my-course",
      title: "My Course",
      description: "A great course",
      contentNodes: [],
    });

    const outline = mapRowsToOutline(course);

    expect(outline.courseId).toBe("course-1");
    expect(outline.slug).toBe("my-course");
    expect(outline.title).toBe("My Course");
    expect(outline.description).toBe("A great course");
  });

  it("builds chapters from container nodes sorted by order asc, regardless of input order", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c2", type: "container", order: 1, title: "Chapter 2" }),
        makeNode({ id: "c1", type: "container", order: 0, title: "Chapter 1" }),
      ],
    });

    const outline = mapRowsToOutline(course);

    expect(outline.chapters.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(outline.chapters.map((c) => c.title)).toEqual([
      "Chapter 1",
      "Chapter 2",
    ]);
  });

  it("groups lessons under the correct chapter and orders them by order asc", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({ id: "c2", type: "container", order: 1 }),
        // Out of order on purpose, and interleaved between chapters.
        makeNode({
          id: "l2",
          type: "lesson",
          parentId: "c1",
          order: 1,
          title: "Lesson 2",
        }),
        makeNode({
          id: "l3",
          type: "lesson",
          parentId: "c2",
          order: 0,
          title: "Lesson 3",
        }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          title: "Lesson 1",
        }),
      ],
    });

    const outline = mapRowsToOutline(course);

    const chapter1 = outline.chapters.find((c) => c.id === "c1")!;
    const chapter2 = outline.chapters.find((c) => c.id === "c2")!;

    expect(chapter1.lessons.map((l) => l.id)).toEqual(["l1", "l2"]);
    expect(chapter2.lessons.map((l) => l.id)).toEqual(["l3"]);
  });

  it("copies id, title, order, durationSeconds, isPreview onto each lesson", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 3,
          title: "Intro",
          durationSeconds: 120,
          isPreview: true,
        }),
      ],
    });

    const outline = mapRowsToOutline(course);
    const lesson = outline.chapters[0].lessons[0];

    expect(lesson).toMatchObject({
      id: "l1",
      title: "Intro",
      order: 3,
      durationSeconds: 120,
      isPreview: true,
    });
  });

  it("uses lessonProgress[0] when present: positionSeconds, completed=true when completedAt set, updatedAt copied", () => {
    const updatedAt = new Date("2026-01-01T00:00:00.000Z");
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          lessonProgress: [
            {
              positionSeconds: 42,
              completedAt: new Date("2026-01-02T00:00:00.000Z"),
              updatedAt,
            },
          ],
        }),
      ],
    });

    const outline = mapRowsToOutline(course);
    const lesson = outline.chapters[0].lessons[0];

    expect(lesson.progress).toEqual({
      positionSeconds: 42,
      completed: true,
      updatedAt,
    });
  });

  it("sets completed=false when completedAt is null, even with progress present", () => {
    const updatedAt = new Date("2026-01-01T00:00:00.000Z");
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          lessonProgress: [
            {
              positionSeconds: 15,
              completedAt: null,
              updatedAt,
            },
          ],
        }),
      ],
    });

    const outline = mapRowsToOutline(course);
    const lesson = outline.chapters[0].lessons[0];

    expect(lesson.progress).toEqual({
      positionSeconds: 15,
      completed: false,
      updatedAt,
    });
  });

  it("defaults progress to positionSeconds=0, completed=false, updatedAt=null when lessonProgress is empty", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          lessonProgress: [],
        }),
      ],
    });

    const outline = mapRowsToOutline(course);
    const lesson = outline.chapters[0].lessons[0];

    expect(lesson.progress).toEqual({
      positionSeconds: 0,
      completed: false,
      updatedAt: null,
    });
  });

  it("sets hasVideo=true when bunnyVideoId is set and bunnyStatus is 'finished', false when bunnyVideoId is null (T6)", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          bunnyVideoId: "bunny-abc",
          bunnyStatus: "finished",
        }),
        makeNode({
          id: "l2",
          type: "lesson",
          parentId: "c1",
          order: 1,
          bunnyVideoId: null,
          bunnyStatus: null,
        }),
      ],
    });

    const outline = mapRowsToOutline(course);
    const [lesson1, lesson2] = outline.chapters[0].lessons;

    expect(lesson1.hasVideo).toBe(true);
    expect(lesson2.hasVideo).toBe(false);
  });

  it("sets hasVideo=false when bunnyVideoId is an empty string (F4)", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          bunnyVideoId: "",
        }),
      ],
    });

    const outline = mapRowsToOutline(course);
    const [lesson1] = outline.chapters[0].lessons;

    expect(lesson1.hasVideo).toBe(false);
  });

  // PR-3A regression: bunnyVideoId is assigned the moment upload STARTS, well
  // before transcoding finishes. hasVideo must gate on bunnyStatus, not just
  // guid presence — otherwise the outline row (and downstream watch page)
  // would treat an in-flight upload as playable.
  it("sets hasVideo=false when bunnyVideoId is set but bunnyStatus is 'uploading' (PR-3A regression)", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          bunnyVideoId: "bunny-abc",
          bunnyStatus: "uploading",
        }),
      ],
    });

    const outline = mapRowsToOutline(course);
    const [lesson1] = outline.chapters[0].lessons;

    expect(lesson1.hasVideo).toBe(false);
  });

  it("sets hasVideo=false when bunnyVideoId is set but bunnyStatus is 'processing'", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          bunnyVideoId: "bunny-abc",
          bunnyStatus: "processing",
        }),
      ],
    });

    const outline = mapRowsToOutline(course);
    const [lesson1] = outline.chapters[0].lessons;

    expect(lesson1.hasVideo).toBe(false);
  });

  it("sets hasVideo=false when bunnyVideoId is set but bunnyStatus is 'errored'", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          bunnyVideoId: "bunny-abc",
          bunnyStatus: "errored",
        }),
      ],
    });

    const outline = mapRowsToOutline(course);
    const [lesson1] = outline.chapters[0].lessons;

    expect(lesson1.hasVideo).toBe(false);
  });

  it("sets hasVideo=true only when bunnyStatus is exactly 'finished'", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          bunnyVideoId: "bunny-abc",
          bunnyStatus: "finished",
        }),
      ],
    });

    const outline = mapRowsToOutline(course);
    const [lesson1] = outline.chapters[0].lessons;

    expect(lesson1.hasVideo).toBe(true);
  });

  it("gives a container with no lessons an empty lessons array", () => {
    const course = makeCourse({
      contentNodes: [makeNode({ id: "c1", type: "container", order: 0 })],
    });

    const outline = mapRowsToOutline(course);

    expect(outline.chapters).toHaveLength(1);
    expect(outline.chapters[0].lessons).toEqual([]);
  });

  it("excludes top-level lessons (parentId null) from the outline", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          title: "Nested lesson",
        }),
        makeNode({
          id: "l2",
          type: "lesson",
          parentId: null,
          order: 1,
          title: "Top-level lesson",
        }),
      ],
    });

    const outline = mapRowsToOutline(course);

    const allLessonIds = outline.chapters.flatMap((c) =>
      c.lessons.map((l) => l.id),
    );
    expect(allLessonIds).toEqual(["l1"]);
  });

  it("excludes lessons whose parentId points to a non-container node", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
        }),
        // l2's parent (l1) is a lesson, not a container.
        makeNode({
          id: "l2",
          type: "lesson",
          parentId: "l1",
          order: 1,
        }),
      ],
    });

    const outline = mapRowsToOutline(course);

    const allLessonIds = outline.chapters.flatMap((c) =>
      c.lessons.map((l) => l.id),
    );
    expect(allLessonIds).toEqual(["l1"]);
  });

  // F11 — per-lesson release control WITHIN a published course. An
  // unpublished lesson must never appear in the student-facing outline.
  it("excludes lessons whose published is false, keeping published siblings", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          title: "Released lesson",
          published: true,
        }),
        makeNode({
          id: "l2",
          type: "lesson",
          parentId: "c1",
          order: 1,
          title: "Draft lesson",
          published: false,
        }),
      ],
    });

    const outline = mapRowsToOutline(course);

    const allLessonIds = outline.chapters.flatMap((c) =>
      c.lessons.map((l) => l.id),
    );
    expect(allLessonIds).toEqual(["l1"]);
  });

  it("gives a chapter an empty lessons array when every one of its lessons is unpublished", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          published: false,
        }),
      ],
    });

    const outline = mapRowsToOutline(course);

    expect(outline.chapters).toHaveLength(1);
    expect(outline.chapters[0].lessons).toEqual([]);
  });

  // F3 — a course owner/admin previewing their own draft content passes
  // includeUnpublished=true to keep unpublished lessons in the outline.
  it("keeps unpublished lessons when includeUnpublished is true (F3 preview)", () => {
    const course = makeCourse({
      contentNodes: [
        makeNode({ id: "c1", type: "container", order: 0 }),
        makeNode({
          id: "l1",
          type: "lesson",
          parentId: "c1",
          order: 0,
          title: "Released lesson",
          published: true,
        }),
        makeNode({
          id: "l2",
          type: "lesson",
          parentId: "c1",
          order: 1,
          title: "Draft lesson",
          published: false,
        }),
      ],
    });

    const outline = mapRowsToOutline(course, true);

    const allLessonIds = outline.chapters.flatMap((c) =>
      c.lessons.map((l) => l.id),
    );
    expect(allLessonIds).toEqual(["l1", "l2"]);
  });
});
