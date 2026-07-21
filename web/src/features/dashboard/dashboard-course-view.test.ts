import { describe, expect, it } from "vitest";
import {
  type CourseOutline,
  type OutlineChapter,
  type OutlineLesson,
} from "@/features/player/outline-core";
import { type EnrolledCourse } from "./enrolled-course";
import { deriveDashboardCourseView } from "./dashboard-course-view";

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

function makeEnrolledCourse(overrides: Partial<EnrolledCourse> = {}): EnrolledCourse {
  return {
    outline: makeOutline(),
    thumbnailUrl: null,
    enrolledAt: new Date("2026-01-01T00:00:00Z"),
    expiresAt: null,
    ...overrides,
  };
}

describe("deriveDashboardCourseView", () => {
  it("derives a partially-complete multi-chapter course: percentComplete rounds, nextUp resumes the active lesson with its own chapter's title", () => {
    const outline = makeOutline({
      slug: "algebra-101",
      title: "Algebra 101",
      description: "Learn algebra",
      chapters: [
        makeChapter({
          id: "c1",
          title: "Chapter One",
          lessons: [
            makeLesson({
              id: "l1",
              title: "Intro",
              progress: {
                positionSeconds: 30,
                completed: true,
                updatedAt: new Date("2026-01-01T00:00:00Z"),
              },
            }),
          ],
        }),
        makeChapter({
          id: "c2",
          title: "Chapter Two",
          lessons: [
            makeLesson({
              id: "l2",
              title: "Fractions",
              progress: {
                positionSeconds: 15,
                completed: false,
                updatedAt: new Date("2026-02-01T00:00:00Z"),
              },
            }),
            makeLesson({ id: "l3", title: "Decimals" }),
          ],
        }),
      ],
    });
    const course = makeEnrolledCourse({
      outline,
      thumbnailUrl: "https://example.com/thumb.jpg",
    });

    const view = deriveDashboardCourseView(course, new Date("2026-03-01T00:00:00Z"));

    expect(view.slug).toBe("algebra-101");
    expect(view.title).toBe("Algebra 101");
    expect(view.description).toBe("Learn algebra");
    expect(view.thumbnailUrl).toBe("https://example.com/thumb.jpg");
    expect(view.isExpired).toBe(false);
    expect(view.chapterCount).toBe(2);
    expect(view.lessonCount).toBe(3);
    expect(view.completedCount).toBe(1);
    // 1/3 = 33.33... -> rounds to 33
    expect(view.percentComplete).toBe(33);
    expect(view.nextUp).toEqual({
      lessonId: "l2",
      lessonTitle: "Fractions",
      chapterTitle: "Chapter Two",
      label: "Continue",
    });
  });

  it("derives a not-started course: label Start, nextUp is the first lesson, percentComplete 0, completedCount 0", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          title: "Only Chapter",
          lessons: [
            makeLesson({ id: "l1", title: "First Lesson" }),
            makeLesson({ id: "l2", title: "Second Lesson" }),
          ],
        }),
      ],
    });
    const course = makeEnrolledCourse({ outline });

    const view = deriveDashboardCourseView(course);

    expect(view.completedCount).toBe(0);
    expect(view.percentComplete).toBe(0);
    expect(view.nextUp).toEqual({
      lessonId: "l1",
      lessonTitle: "First Lesson",
      chapterTitle: "Only Chapter",
      label: "Start",
    });
  });

  it("derives a fully-completed course: percentComplete 100, nextUp reflects deriveContinueAction's fallback (resume the last lesson)", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          title: "Chapter One",
          lessons: [
            makeLesson({
              id: "l1",
              title: "First Lesson",
              progress: {
                positionSeconds: 100,
                completed: true,
                updatedAt: new Date("2026-01-01T00:00:00Z"),
              },
            }),
            makeLesson({
              id: "l2",
              title: "Last Lesson",
              progress: {
                positionSeconds: 200,
                completed: true,
                updatedAt: new Date("2026-02-01T00:00:00Z"), // most recent + last lesson
              },
            }),
          ],
        }),
      ],
    });
    const course = makeEnrolledCourse({ outline });

    const view = deriveDashboardCourseView(course);

    expect(view.percentComplete).toBe(100);
    expect(view.completedCount).toBe(2);
    // deriveContinueAction falls back to resuming the completed last lesson.
    expect(view.nextUp).toEqual({
      lessonId: "l2",
      lessonTitle: "Last Lesson",
      chapterTitle: "Chapter One",
      label: "Continue",
    });
  });

  it("returns isExpired true and nextUp null for an expired course, while counts/percent/duration stay populated", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [
            makeLesson({
              id: "l1",
              durationSeconds: 600,
              progress: {
                positionSeconds: 600,
                completed: true,
                updatedAt: new Date("2026-01-01T00:00:00Z"),
              },
            }),
            makeLesson({ id: "l2", durationSeconds: 300 }),
          ],
        }),
      ],
    });
    const now = new Date("2026-05-01T00:00:00Z");
    const course = makeEnrolledCourse({
      outline,
      expiresAt: new Date("2026-04-01T00:00:00Z"), // in the past relative to `now`
    });

    const view = deriveDashboardCourseView(course, now);

    expect(view.isExpired).toBe(true);
    expect(view.nextUp).toBeNull();
    expect(view.lessonCount).toBe(2);
    expect(view.completedCount).toBe(1);
    expect(view.percentComplete).toBe(50);
    expect(view.totalDurationLabel).toBe("15 นาที");
  });

  it("treats a null expiresAt (lifetime access) as not expired", () => {
    const course = makeEnrolledCourse({
      outline: makeOutline({
        chapters: [makeChapter({ lessons: [makeLesson({ id: "l1" })] })],
      }),
      expiresAt: null,
    });

    const view = deriveDashboardCourseView(course, new Date("2099-01-01T00:00:00Z"));

    expect(view.isExpired).toBe(false);
  });

  it("handles a zero-lesson course (chapter with empty lessons) without dividing by zero", () => {
    const outline = makeOutline({
      chapters: [makeChapter({ id: "c1", title: "Empty Chapter", lessons: [] })],
    });
    const course = makeEnrolledCourse({ outline });

    const view = deriveDashboardCourseView(course);

    expect(view.lessonCount).toBe(0);
    expect(view.percentComplete).toBe(0);
    expect(view.nextUp).toBeNull();
    expect(view.totalDurationLabel).toBeNull();
  });

  it("handles a course with no chapters at all without dividing by zero", () => {
    const outline = makeOutline({ chapters: [] });
    const course = makeEnrolledCourse({ outline });

    const view = deriveDashboardCourseView(course);

    expect(view.chapterCount).toBe(0);
    expect(view.lessonCount).toBe(0);
    expect(view.percentComplete).toBe(0);
    expect(view.nextUp).toBeNull();
  });

  it("returns totalDurationLabel null when every lesson's durationSeconds is unknown", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [
            makeLesson({ id: "l1", durationSeconds: null }),
            makeLesson({ id: "l2", durationSeconds: null }),
          ],
        }),
      ],
    });
    const course = makeEnrolledCourse({ outline });

    const view = deriveDashboardCourseView(course);

    expect(view.totalDurationLabel).toBeNull();
  });

  it("formats totalDurationLabel from only the known durations when some are unknown", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [
            makeLesson({ id: "l1", durationSeconds: 600 }),
            makeLesson({ id: "l2", durationSeconds: null }),
            makeLesson({ id: "l3", durationSeconds: 1200 }),
          ],
        }),
      ],
    });
    const course = makeEnrolledCourse({ outline });

    const view = deriveDashboardCourseView(course);

    // 600 + 1200 = 1800s = 30m
    expect(view.totalDurationLabel).toBe("30 นาที");
  });

  it("resolves nextUp.chapterTitle correctly when the continue lesson lives in the second chapter", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          title: "First Chapter",
          lessons: [
            makeLesson({
              id: "l1",
              title: "Done Lesson",
              progress: {
                positionSeconds: 60,
                completed: true,
                updatedAt: new Date("2026-01-01T00:00:00Z"),
              },
            }),
          ],
        }),
        makeChapter({
          id: "c2",
          title: "Second Chapter",
          lessons: [
            makeLesson({
              id: "l2",
              title: "Next Lesson",
              // not started; deriveContinueAction advances here from l1
            }),
          ],
        }),
      ],
    });
    const course = makeEnrolledCourse({ outline });

    const view = deriveDashboardCourseView(course);

    expect(view.nextUp).not.toBeNull();
    expect(view.nextUp?.lessonId).toBe("l2");
    expect(view.nextUp?.chapterTitle).toBe("Second Chapter");
  });

  it("threads `now` through: the same course is expired or not depending purely on the `now` argument", () => {
    const outline = makeOutline({
      chapters: [makeChapter({ lessons: [makeLesson({ id: "l1" })] })],
    });
    const course = makeEnrolledCourse({
      outline,
      expiresAt: new Date("2026-06-15T00:00:00Z"),
    });

    const before = deriveDashboardCourseView(course, new Date("2026-06-01T00:00:00Z"));
    const atBoundary = deriveDashboardCourseView(course, new Date("2026-06-15T00:00:00Z"));
    const after = deriveDashboardCourseView(course, new Date("2026-07-01T00:00:00Z"));

    expect(before.isExpired).toBe(false);
    expect(atBoundary.isExpired).toBe(true); // non-strict boundary, mirrors isEnrollmentExpired
    expect(after.isExpired).toBe(true);
  });
});
