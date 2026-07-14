import { describe, expect, it } from "vitest";
import type {
  CourseOutline,
  OutlineChapter,
  OutlineLesson,
  OutlineSummary,
} from "@/features/player/outline-core";
import type { EnrolledCourse } from "./enrolled-course";
import { buildCourseCardProps } from "./course-card-props";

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
    title: "Course Title",
    description: "Course description",
    chapters: [],
    ...overrides,
  };
}

function makeEnrolledCourse(
  overrides: Partial<EnrolledCourse> = {},
): EnrolledCourse {
  return {
    outline: makeOutline(),
    thumbnailUrl: "https://example.com/thumb.png",
    enrolledAt: new Date("2026-01-01T00:00:00Z"),
    expiresAt: null,
    ...overrides,
  };
}

describe("buildCourseCardProps", () => {
  it("maps slug/title/description/thumbnailUrl/progress from the outline when no summary is passed", () => {
    const course = makeEnrolledCourse({
      outline: makeOutline({
        slug: "my-course",
        title: "My Course",
        description: "A great course",
        chapters: [
          makeChapter({
            lessons: [
              makeLesson({ id: "l1", progress: { positionSeconds: 0, completed: true, updatedAt: null } }),
              makeLesson({ id: "l2", progress: { positionSeconds: 0, completed: false, updatedAt: null } }),
            ],
          }),
        ],
      }),
      thumbnailUrl: "https://example.com/my-thumb.png",
    });

    expect(buildCourseCardProps(course)).toEqual({
      slug: "my-course",
      title: "My Course",
      description: "A great course",
      thumbnailUrl: "https://example.com/my-thumb.png",
      isExpired: false,
      progress: { completedCount: 1, total: 2 },
    });
  });

  it("uses a passed-in summary verbatim instead of recomputing it from the outline", () => {
    const course = makeEnrolledCourse({
      outline: makeOutline({
        chapters: [
          makeChapter({
            lessons: [
              makeLesson({ id: "l1", progress: { positionSeconds: 0, completed: true, updatedAt: null } }),
              makeLesson({ id: "l2", progress: { positionSeconds: 0, completed: true, updatedAt: null } }),
            ],
          }),
        ],
      }),
    });

    // Deliberately mismatched vs. the outline's real counts (real: completed=2, total=2).
    const stubSummary: OutlineSummary = {
      completedCount: 99,
      total: 100,
      continueLessonId: null,
    };

    const result = buildCourseCardProps(course, stubSummary);

    expect(result.progress).toEqual({ completedCount: 99, total: 100 });
  });

  it("passes through a null description and null thumbnailUrl", () => {
    const course = makeEnrolledCourse({
      outline: makeOutline({ description: null }),
      thumbnailUrl: null,
    });

    const result = buildCourseCardProps(course);

    expect(result.description).toBeNull();
    expect(result.thumbnailUrl).toBeNull();
  });

  it("marks isExpired false and keeps progress for a lifetime (expiresAt null) enrollment", () => {
    const course = makeEnrolledCourse({ expiresAt: null });

    const result = buildCourseCardProps(course);

    expect(result.isExpired).toBe(false);
    expect(result.progress).toBeDefined();
  });

  it("marks isExpired false and keeps progress for a not-yet-expired enrollment", () => {
    const course = makeEnrolledCourse({
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
    });

    const result = buildCourseCardProps(course);

    expect(result.isExpired).toBe(false);
    expect(result.progress).toBeDefined();
  });

  it("marks isExpired true and drops progress for an expired enrollment", () => {
    const course = makeEnrolledCourse({
      expiresAt: new Date(Date.now() - 1000 * 60 * 60 * 24),
    });

    const result = buildCourseCardProps(course);

    expect(result.isExpired).toBe(true);
    expect(result.progress).toBeUndefined();
  });
});
