import { describe, expect, it } from "vitest";
import {
  type CourseOutline,
  type OutlineChapter,
  type OutlineLesson,
  deriveOutlineSummary,
} from "@/features/player/outline-core";
import {
  type EnrolledCourse,
  aggregateDashboardStats,
  deriveDashboardStats,
  deriveLastActivity,
  pickMostRecentCourse,
  sortCoursesByActivity,
} from "./enrolled-course";

function makeLesson(overrides: Partial<OutlineLesson> = {}): OutlineLesson {
  return {
    id: "lesson-1",
    title: "Lesson",
    order: 0,
    durationSeconds: null,
    isPreview: false,
    hasVideo: true,
    progress: {
      positionSeconds: 0,
      completed: false,
      updatedAt: null,
    },
    ...overrides,
  };
}

function makeChapter(overrides: Partial<OutlineChapter> = {}): OutlineChapter {
  return {
    id: "chapter-1",
    title: "Chapter",
    order: 0,
    lessons: [],
    ...overrides,
  };
}

function makeOutline(overrides: Partial<CourseOutline> = {}): CourseOutline {
  return {
    courseId: "course-1",
    slug: "course-slug",
    title: "Course",
    description: null,
    chapters: [],
    ...overrides,
  };
}

/**
 * Builds a course outline with N lessons, each optionally started/completed
 * at a given updatedAt.
 */
function makeCourseWithLessons(
  courseId: string,
  lessons: { completed: boolean; updatedAt: string | null }[],
): CourseOutline {
  return makeOutline({
    courseId,
    chapters: [
      makeChapter({
        lessons: lessons.map((lesson, index) =>
          makeLesson({
            id: `${courseId}-l${index}`,
            progress: {
              positionSeconds: lesson.updatedAt ? 15 : 0,
              completed: lesson.completed,
              updatedAt: lesson.updatedAt ? new Date(lesson.updatedAt) : null,
            },
          }),
        ),
      }),
    ],
  });
}

function makeEnrolledCourse(
  overrides: Partial<EnrolledCourse> = {},
): EnrolledCourse {
  return {
    outline: makeOutline(),
    thumbnailUrl: null,
    enrolledAt: new Date("2026-01-01T00:00:00Z"),
    expiresAt: null,
    ...overrides,
  };
}

describe("deriveLastActivity", () => {
  it("returns null when no lesson has been started", () => {
    const outline = makeCourseWithLessons("c1", [
      { completed: false, updatedAt: null },
      { completed: false, updatedAt: null },
    ]);
    expect(deriveLastActivity(outline)).toBeNull();
  });

  it("picks the max updatedAt across all lessons", () => {
    const outline = makeCourseWithLessons("c1", [
      { completed: false, updatedAt: "2026-01-01T00:00:00Z" },
      { completed: true, updatedAt: "2026-06-01T00:00:00Z" },
      { completed: false, updatedAt: "2026-03-01T00:00:00Z" },
    ]);
    expect(deriveLastActivity(outline)).toEqual(new Date("2026-06-01T00:00:00Z"));
  });
});

describe("pickMostRecentCourse", () => {
  it("returns null for an empty list", () => {
    expect(pickMostRecentCourse([])).toBeNull();
  });

  it("returns null when no course has any activity", () => {
    const courses = [
      makeEnrolledCourse({
        outline: makeCourseWithLessons("c1", [{ completed: false, updatedAt: null }]),
      }),
      makeEnrolledCourse({
        outline: makeCourseWithLessons("c2", [{ completed: false, updatedAt: null }]),
      }),
    ];
    expect(pickMostRecentCourse(courses)).toBeNull();
  });

  it("picks the course with the max updatedAt", () => {
    const older = makeEnrolledCourse({
      outline: makeCourseWithLessons("older", [
        { completed: false, updatedAt: "2026-01-01T00:00:00Z" },
      ]),
    });
    const newer = makeEnrolledCourse({
      outline: makeCourseWithLessons("newer", [
        { completed: false, updatedAt: "2026-06-01T00:00:00Z" },
      ]),
    });
    expect(pickMostRecentCourse([older, newer])).toBe(newer);
  });

  it("ignores courses with no activity when others have activity", () => {
    const started = makeEnrolledCourse({
      outline: makeCourseWithLessons("started", [
        { completed: false, updatedAt: "2026-01-01T00:00:00Z" },
      ]),
    });
    const notStarted = makeEnrolledCourse({
      outline: makeCourseWithLessons("not-started", [
        { completed: false, updatedAt: null },
      ]),
    });
    expect(pickMostRecentCourse([notStarted, started])).toBe(started);
  });

  it("tie-breaks equal timestamps by earlier index in the input array", () => {
    const sameTime = "2026-05-01T00:00:00Z";
    const first = makeEnrolledCourse({
      outline: makeCourseWithLessons("first", [{ completed: false, updatedAt: sameTime }]),
    });
    const second = makeEnrolledCourse({
      outline: makeCourseWithLessons("second", [{ completed: false, updatedAt: sameTime }]),
    });
    expect(pickMostRecentCourse([first, second])).toBe(first);
  });
});

describe("sortCoursesByActivity", () => {
  it("orders active courses by activity descending", () => {
    const older = makeEnrolledCourse({
      outline: makeCourseWithLessons("older", [
        { completed: false, updatedAt: "2026-01-01T00:00:00Z" },
      ]),
    });
    const newest = makeEnrolledCourse({
      outline: makeCourseWithLessons("newest", [
        { completed: false, updatedAt: "2026-06-01T00:00:00Z" },
      ]),
    });
    const middle = makeEnrolledCourse({
      outline: makeCourseWithLessons("middle", [
        { completed: false, updatedAt: "2026-03-01T00:00:00Z" },
      ]),
    });

    const sorted = sortCoursesByActivity([older, newest, middle]);
    expect(sorted.map((c) => c.outline.courseId)).toEqual(["newest", "middle", "older"]);
  });

  it("sorts null-activity courses last", () => {
    const active = makeEnrolledCourse({
      outline: makeCourseWithLessons("active", [
        { completed: false, updatedAt: "2026-01-01T00:00:00Z" },
      ]),
    });
    const neverStarted = makeEnrolledCourse({
      outline: makeCourseWithLessons("never-started", [
        { completed: false, updatedAt: null },
      ]),
    });

    const sorted = sortCoursesByActivity([neverStarted, active]);
    expect(sorted.map((c) => c.outline.courseId)).toEqual(["active", "never-started"]);
  });

  it("tie-breaks null-activity courses by enrolledAt descending (newest enrollment first)", () => {
    const olderEnrollment = makeEnrolledCourse({
      outline: makeCourseWithLessons("older-enrollment", [
        { completed: false, updatedAt: null },
      ]),
      enrolledAt: new Date("2026-01-01T00:00:00Z"),
    });
    const newerEnrollment = makeEnrolledCourse({
      outline: makeCourseWithLessons("newer-enrollment", [
        { completed: false, updatedAt: null },
      ]),
      enrolledAt: new Date("2026-06-01T00:00:00Z"),
    });

    const sorted = sortCoursesByActivity([olderEnrollment, newerEnrollment]);
    expect(sorted.map((c) => c.outline.courseId)).toEqual([
      "newer-enrollment",
      "older-enrollment",
    ]);
  });

  it("does not mutate the input array", () => {
    const older = makeEnrolledCourse({
      outline: makeCourseWithLessons("older", [
        { completed: false, updatedAt: "2026-01-01T00:00:00Z" },
      ]),
    });
    const newer = makeEnrolledCourse({
      outline: makeCourseWithLessons("newer", [
        { completed: false, updatedAt: "2026-06-01T00:00:00Z" },
      ]),
    });
    const input = [older, newer];
    const inputCopy = [...input];

    const sorted = sortCoursesByActivity(input);

    expect(input).toEqual(inputCopy);
    expect(sorted).not.toBe(input);
    expect(sorted.map((c) => c.outline.courseId)).toEqual(["newer", "older"]);
  });
});

describe("deriveDashboardStats", () => {
  it("returns all zeros for an empty list", () => {
    expect(deriveDashboardStats([])).toEqual({
      coursesInProgress: 0,
      coursesCompleted: 0,
      lessonsCompleted: 0,
    });
  });

  it("counts not-started, in-progress, and fully-completed courses correctly", () => {
    const notStarted = makeEnrolledCourse({
      outline: makeCourseWithLessons("not-started", [
        { completed: false, updatedAt: null },
        { completed: false, updatedAt: null },
      ]),
    });
    const inProgress = makeEnrolledCourse({
      outline: makeCourseWithLessons("in-progress", [
        { completed: true, updatedAt: "2026-01-01T00:00:00Z" },
        { completed: false, updatedAt: "2026-02-01T00:00:00Z" },
      ]),
    });
    const completed = makeEnrolledCourse({
      outline: makeCourseWithLessons("completed", [
        { completed: true, updatedAt: "2026-01-01T00:00:00Z" },
        { completed: true, updatedAt: "2026-02-01T00:00:00Z" },
      ]),
    });

    const stats = deriveDashboardStats([notStarted, inProgress, completed]);
    expect(stats).toEqual({
      coursesInProgress: 1,
      coursesCompleted: 1,
      lessonsCompleted: 3, // 1 from in-progress + 2 from completed
    });
  });

  it("does not count a course with zero lessons as completed", () => {
    const empty = makeEnrolledCourse({ outline: makeCourseWithLessons("empty", []) });
    const stats = deriveDashboardStats([empty]);
    expect(stats).toEqual({
      coursesInProgress: 0,
      coursesCompleted: 0,
      lessonsCompleted: 0,
    });
  });
});

describe("aggregateDashboardStats", () => {
  it("returns all zeros for an empty list", () => {
    expect(aggregateDashboardStats([])).toEqual({
      coursesInProgress: 0,
      coursesCompleted: 0,
      lessonsCompleted: 0,
    });
  });

  it("counts not-started, in-progress, and fully-completed courses correctly", () => {
    const notStarted = makeCourseWithLessons("not-started", [
      { completed: false, updatedAt: null },
      { completed: false, updatedAt: null },
    ]);
    const inProgress = makeCourseWithLessons("in-progress", [
      { completed: true, updatedAt: "2026-01-01T00:00:00Z" },
      { completed: false, updatedAt: "2026-02-01T00:00:00Z" },
    ]);
    const completed = makeCourseWithLessons("completed", [
      { completed: true, updatedAt: "2026-01-01T00:00:00Z" },
      { completed: true, updatedAt: "2026-02-01T00:00:00Z" },
    ]);

    const summaries = [notStarted, inProgress, completed].map(deriveOutlineSummary);
    const stats = aggregateDashboardStats(summaries);
    expect(stats).toEqual({
      coursesInProgress: 1,
      coursesCompleted: 1,
      lessonsCompleted: 3, // 1 from in-progress + 2 from completed
    });
  });

  it("does not count a course with zero lessons as completed", () => {
    const empty = deriveOutlineSummary(makeCourseWithLessons("empty", []));
    const stats = aggregateDashboardStats([empty]);
    expect(stats).toEqual({
      coursesInProgress: 0,
      coursesCompleted: 0,
      lessonsCompleted: 0,
    });
  });
});
