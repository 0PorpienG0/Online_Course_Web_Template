import { beforeEach, describe, expect, it, vi } from "vitest";

// load-watch-payload.ts is a plain "server-only" shared loader (not "use
// server"). Mock server-only itself the same way every other server-side
// unit test in this repo does.
vi.mock("server-only", () => ({}));

const {
  findUniqueMock,
  findByUserAndCourseMock,
  getCourseOutlineMock,
  isCoursePreviewerMock,
} = vi.hoisted(() => ({
  findUniqueMock: vi.fn(),
  findByUserAndCourseMock: vi.fn(),
  getCourseOutlineMock: vi.fn(),
  isCoursePreviewerMock: vi.fn(),
}));

// Data-layer boundaries are mocked; the pure decision logic in between
// (getActiveEnrollment, deriveWatchRender, the outline-core derivations) runs
// for real so this test proves the ACTUAL wiring, not a re-statement of it.
vi.mock("@/shared/db/client", () => ({
  prisma: { contentNode: { findUnique: findUniqueMock } },
}));

vi.mock("@/features/video-protect/stores", () => ({
  enrollmentStore: { findByUserAndCourse: findByUserAndCourseMock },
}));

vi.mock("@/features/course-site/get-course-outline", () => ({
  getCourseOutline: getCourseOutlineMock,
}));

// F3 — the store-bound preview-privilege resolver. Defaults to "not a previewer"
// (the student path); previewer tests override the return value per-case.
vi.mock("@/features/admin/resolve-previewer.server", () => ({
  isCoursePreviewer: isCoursePreviewerMock,
}));

import { loadWatchPayload } from "./load-watch-payload";
import type { CourseOutline } from "./outline-core";

const USER_ID = "user-1";
const LESSON_ID = "lesson-1";
const COURSE_ID = "course-1";

function lessonRow(overrides: Record<string, unknown> = {}) {
  return {
    title: "Intro to Testing",
    type: "lesson",
    courseId: COURSE_ID,
    bunnyVideoId: "bunny-guid",
    bunnyStatus: "finished",
    published: true,
    course: { title: "Testing 101", slug: "testing-101", published: true },
    chapters: [{ startSeconds: 0, title: "Start" }],
    ...overrides,
  };
}

function enrollmentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "enr-1",
    userId: USER_ID,
    courseId: COURSE_ID,
    watchSecondsUsed: 0,
    watchCapSeconds: null,
    expiresAt: null,
    ...overrides,
  };
}

function outlineFixture(
  overrides: Partial<CourseOutline> = {},
): CourseOutline {
  return {
    courseId: COURSE_ID,
    slug: "testing-101",
    title: "Testing 101",
    description: null,
    chapters: [
      {
        id: "chapter-1",
        title: "Chapter 1",
        order: 0,
        lessons: [
          {
            id: LESSON_ID,
            title: "Intro to Testing",
            order: 0,
            durationSeconds: 120,
            isPreview: false,
            hasVideo: true,
            progress: {
              positionSeconds: 42,
              completed: false,
              updatedAt: null,
            },
          },
          {
            id: "lesson-2",
            title: "Second Lesson",
            order: 1,
            durationSeconds: 180,
            isPreview: false,
            hasVideo: true,
            progress: { positionSeconds: 0, completed: false, updatedAt: null },
          },
        ],
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // Default: the viewer is a plain student, not a previewer.
  isCoursePreviewerMock.mockResolvedValue(false);
});

describe("loadWatchPayload", () => {
  it("returns not_found when the lesson row is missing", async () => {
    findUniqueMock.mockResolvedValue(null);

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result).toEqual({ kind: "not_found" });
    expect(findByUserAndCourseMock).not.toHaveBeenCalled();
    expect(getCourseOutlineMock).not.toHaveBeenCalled();
  });

  it("returns not_found when the node is not a lesson (e.g. a container)", async () => {
    findUniqueMock.mockResolvedValue(lessonRow({ type: "container" }));

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result).toEqual({ kind: "not_found" });
    expect(findByUserAndCourseMock).not.toHaveBeenCalled();
  });

  it("returns no_access with the refusal reason, checked BEFORE coming-soon", async () => {
    // This lesson row would ALSO be coming_soon (bunnyVideoId null) — proves
    // the enrollment gate wins first, so a non-enrolled viewer never learns
    // whether the lesson has a recorded video.
    findUniqueMock.mockResolvedValue(
      lessonRow({ bunnyVideoId: null, bunnyStatus: null }),
    );
    findByUserAndCourseMock.mockResolvedValue(null); // getActiveEnrollment -> "none"

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result).toEqual({
      kind: "no_access",
      reason: "none",
      courseSlug: "testing-101",
    });
    expect(getCourseOutlineMock).not.toHaveBeenCalled();
  });

  it("returns no_access with reason 'expired' for a lapsed enrollment", async () => {
    findUniqueMock.mockResolvedValue(lessonRow());
    findByUserAndCourseMock.mockResolvedValue(
      enrollmentRow({ expiresAt: new Date("2020-01-01T00:00:00Z") }),
    );

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result).toEqual({
      kind: "no_access",
      reason: "expired",
      courseSlug: "testing-101",
    });
  });

  // F11 — publish/draft access gate. Checked AFTER the enrollment gate (a
  // non-enrolled viewer must still see their existing "no_access" reason,
  // never a publish-specific signal), and reuses the existing "not_found"
  // kind (no leak, and no new WatchPayload kind for switch-lesson-core to
  // handle).
  it("returns not_found when the enrolled user requests an unpublished lesson", async () => {
    findUniqueMock.mockResolvedValue(lessonRow({ published: false }));
    findByUserAndCourseMock.mockResolvedValue(enrollmentRow());

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result).toEqual({ kind: "not_found" });
    expect(getCourseOutlineMock).not.toHaveBeenCalled();
  });

  it("returns not_found when the enrolled user requests a lesson in a draft (unpublished) course", async () => {
    findUniqueMock.mockResolvedValue(
      lessonRow({ course: { title: "Testing 101", slug: "testing-101", published: false } }),
    );
    findByUserAndCourseMock.mockResolvedValue(enrollmentRow());

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result).toEqual({ kind: "not_found" });
    expect(getCourseOutlineMock).not.toHaveBeenCalled();
  });

  // F3 — a course owner/admin previewing their own draft content bypasses the
  // publish gate (isCoursePreviewer resolves true) and gets the unpublished
  // lessons back in the outline (includeUnpublished = true).
  it("returns ok for a previewer on an unpublished lesson and includes unpublished lessons in the outline", async () => {
    findUniqueMock.mockResolvedValue(lessonRow({ published: false }));
    findByUserAndCourseMock.mockResolvedValue(enrollmentRow());
    getCourseOutlineMock.mockResolvedValue(outlineFixture());
    isCoursePreviewerMock.mockResolvedValue(true);

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result.kind).toBe("ok");
    expect(isCoursePreviewerMock).toHaveBeenCalledWith(USER_ID, COURSE_ID);
    expect(getCourseOutlineMock).toHaveBeenCalledWith(COURSE_ID, USER_ID, true);
  });

  it("returns ok for a previewer on a draft course", async () => {
    findUniqueMock.mockResolvedValue(
      lessonRow({ course: { title: "Testing 101", slug: "testing-101", published: false } }),
    );
    findByUserAndCourseMock.mockResolvedValue(enrollmentRow());
    getCourseOutlineMock.mockResolvedValue(outlineFixture());
    isCoursePreviewerMock.mockResolvedValue(true);

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result.kind).toBe("ok");
    expect(getCourseOutlineMock).toHaveBeenCalledWith(COURSE_ID, USER_ID, true);
  });

  it("returns the existing no_access reason (not a publish-specific signal) for a non-enrolled user on an unpublished lesson", async () => {
    findUniqueMock.mockResolvedValue(lessonRow({ published: false }));
    findByUserAndCourseMock.mockResolvedValue(null); // getActiveEnrollment -> "none"

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result).toEqual({
      kind: "no_access",
      reason: "none",
      courseSlug: "testing-101",
    });
    expect(getCourseOutlineMock).not.toHaveBeenCalled();
  });

  it("returns coming_soon when enrolled but no playable video yet", async () => {
    findUniqueMock.mockResolvedValue(
      lessonRow({ bunnyVideoId: null, bunnyStatus: null }),
    );
    findByUserAndCourseMock.mockResolvedValue(enrollmentRow());

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result).toEqual({
      kind: "coming_soon",
      courseTitle: "Testing 101",
      courseSlug: "testing-101",
    });
    expect(getCourseOutlineMock).not.toHaveBeenCalled();
  });

  it("returns coming_soon when bunnyStatus has not finished transcoding", async () => {
    findUniqueMock.mockResolvedValue(
      lessonRow({ bunnyVideoId: "bunny-guid", bunnyStatus: "processing" }),
    );
    findByUserAndCourseMock.mockResolvedValue(enrollmentRow());

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result.kind).toBe("coming_soon");
  });

  it("returns ok with outline-derived fields for an enrolled, playable lesson", async () => {
    findUniqueMock.mockResolvedValue(lessonRow());
    findByUserAndCourseMock.mockResolvedValue(enrollmentRow());
    getCourseOutlineMock.mockResolvedValue(outlineFixture());

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    if (result.kind !== "ok") throw new Error(`expected ok, got ${result.kind}`);
    expect(result.lessonId).toBe(LESSON_ID);
    expect(result.title).toBe("Intro to Testing");
    expect(result.courseId).toBe(COURSE_ID);
    expect(result.courseTitle).toBe("Testing 101");
    expect(result.courseSlug).toBe("testing-101");
    expect(result.initialPositionSeconds).toBe(42); // from lesson-1's progress row
    expect(result.nextLessonId).toBe("lesson-2"); // next in flattened order
    expect(result.showRail).toBe(true); // 2 lessons >= 2
    expect(result.chapters).toEqual([{ start: 0, title: "Start" }]);
    expect(result.outline).toEqual(outlineFixture());
    expect(result.summary).toEqual({
      completedCount: 0,
      total: 2,
      continueLessonId: null,
    });
    expect(getCourseOutlineMock).toHaveBeenCalledWith(COURSE_ID, USER_ID, false);
  });

  it("computes showRail=false and initialPositionSeconds=0 for a single-lesson outline never started", async () => {
    findUniqueMock.mockResolvedValue(lessonRow());
    findByUserAndCourseMock.mockResolvedValue(enrollmentRow());
    getCourseOutlineMock.mockResolvedValue(
      outlineFixture({
        chapters: [
          {
            id: "chapter-1",
            title: "Chapter 1",
            order: 0,
            lessons: [
              {
                id: LESSON_ID,
                title: "Intro to Testing",
                order: 0,
                durationSeconds: 120,
                isPreview: false,
                hasVideo: true,
                progress: {
                  positionSeconds: 0,
                  completed: false,
                  updatedAt: null,
                },
              },
            ],
          },
        ],
      }),
    );

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    if (result.kind !== "ok") throw new Error(`expected ok, got ${result.kind}`);
    expect(result.showRail).toBe(false);
    expect(result.initialPositionSeconds).toBe(0);
    expect(result.nextLessonId).toBeNull();
  });

  it("degrades to not_found if the outline loader can't find the lesson's own course (referential-integrity guard)", async () => {
    findUniqueMock.mockResolvedValue(lessonRow());
    findByUserAndCourseMock.mockResolvedValue(enrollmentRow());
    getCourseOutlineMock.mockResolvedValue(null);

    const result = await loadWatchPayload(USER_ID, LESSON_ID);

    expect(result).toEqual({ kind: "not_found" });
  });
});
