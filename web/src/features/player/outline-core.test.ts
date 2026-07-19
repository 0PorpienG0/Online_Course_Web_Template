import { describe, expect, it } from "vitest";
import {
  type CourseOutline,
  type OutlineChapter,
  type OutlineLesson,
  deriveContinueAction,
  deriveOutlineSummary,
  flattenLessons,
  formatDurationOrZero,
  formatLessonDuration,
  formatTotalDuration,
  nextInFlattenedOrder,
  nextRecordedInFlattenedOrder,
  sumKnownDurations,
} from "./outline-core";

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

describe("flattenLessons", () => {
  it("preserves multi-chapter order: chapters in array order, then lessons in array order", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          lessons: [
            makeLesson({ id: "l1" }),
            makeLesson({ id: "l2" }),
          ],
        }),
        makeChapter({
          id: "c2",
          lessons: [
            makeLesson({ id: "l3" }),
            makeLesson({ id: "l4" }),
          ],
        }),
      ],
    });

    const flattened = flattenLessons(outline);
    expect(flattened.map((l) => l.id)).toEqual(["l1", "l2", "l3", "l4"]);
  });

  it("returns an empty array for a course with no chapters", () => {
    const outline = makeOutline({ chapters: [] });
    expect(flattenLessons(outline)).toEqual([]);
  });

  it("returns an empty array for a course with chapters but no lessons", () => {
    const outline = makeOutline({ chapters: [makeChapter({ lessons: [] })] });
    expect(flattenLessons(outline)).toEqual([]);
  });
});

describe("deriveOutlineSummary", () => {
  it("counts total lessons and completed lessons", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [
            makeLesson({ id: "l1", progress: { positionSeconds: 0, completed: true, updatedAt: null } }),
            makeLesson({ id: "l2", progress: { positionSeconds: 0, completed: false, updatedAt: null } }),
            makeLesson({ id: "l3", progress: { positionSeconds: 0, completed: true, updatedAt: null } }),
          ],
        }),
      ],
    });

    const summary = deriveOutlineSummary(outline);
    expect(summary.total).toBe(3);
    expect(summary.completedCount).toBe(2);
  });

  it("picks the lesson with the latest updatedAt as continueLessonId", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [
            makeLesson({
              id: "l1",
              progress: { positionSeconds: 10, completed: false, updatedAt: new Date("2026-01-01T00:00:00Z") },
            }),
            makeLesson({
              id: "l2",
              progress: { positionSeconds: 20, completed: false, updatedAt: new Date("2026-06-01T00:00:00Z") },
            }),
            makeLesson({
              id: "l3",
              progress: { positionSeconds: 30, completed: false, updatedAt: new Date("2026-03-01T00:00:00Z") },
            }),
          ],
        }),
      ],
    });

    const summary = deriveOutlineSummary(outline);
    expect(summary.continueLessonId).toBe("l2");
  });

  it("tie-breaks equal updatedAt timestamps by earliest flattened order", () => {
    const sameTime = new Date("2026-05-01T00:00:00Z");
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [
            makeLesson({ id: "l1", progress: { positionSeconds: 0, completed: false, updatedAt: sameTime } }),
            makeLesson({ id: "l2", progress: { positionSeconds: 0, completed: false, updatedAt: sameTime } }),
          ],
        }),
      ],
    });

    const summary = deriveOutlineSummary(outline);
    expect(summary.continueLessonId).toBe("l1");
  });

  it("returns null continueLessonId when no lesson has been started", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [
            makeLesson({ id: "l1" }),
            makeLesson({ id: "l2" }),
          ],
        }),
      ],
    });

    const summary = deriveOutlineSummary(outline);
    expect(summary.continueLessonId).toBeNull();
  });

  it("returns zeroed summary for an empty course", () => {
    const outline = makeOutline({ chapters: [] });
    expect(deriveOutlineSummary(outline)).toEqual({
      completedCount: 0,
      total: 0,
      continueLessonId: null,
    });
  });

  // F11 — unpublished lessons are filtered out upstream (course-outline-map),
  // so an outline never contains them; the denominator self-corrects to
  // count only RELEASED lessons, making a clean 100% reachable. This proves
  // the denominator math using an outline that already reflects that
  // filtering (3 authored lessons, 1 unpublished -> only 2 reach the outline).
  it("counts only released (already-filtered) lessons in the denominator, so completing them all reaches 100%", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          // Represents a course with 3 authored lessons where 1 is
          // unpublished; the unpublished lesson never makes it into the
          // outline at all, so only 2 lessons are present here.
          lessons: [
            makeLesson({ id: "l1", progress: { positionSeconds: 0, completed: true, updatedAt: null } }),
            makeLesson({ id: "l2", progress: { positionSeconds: 0, completed: true, updatedAt: null } }),
          ],
        }),
      ],
    });

    const summary = deriveOutlineSummary(outline);
    expect(summary.total).toBe(2);
    expect(summary.completedCount).toBe(2);
    expect(summary.completedCount).toBe(summary.total); // 100% reachable
  });
});

describe("nextInFlattenedOrder", () => {
  const outline = makeOutline({
    chapters: [
      makeChapter({
        id: "c1",
        lessons: [makeLesson({ id: "l1" }), makeLesson({ id: "l2" })],
      }),
      makeChapter({
        id: "c2",
        lessons: [makeLesson({ id: "l3" }), makeLesson({ id: "l4" })],
      }),
    ],
  });

  it("returns the next lesson within the same chapter", () => {
    expect(nextInFlattenedOrder(outline, "l1")).toBe("l2");
  });

  it("returns the first lesson of the next chapter when crossing a chapter boundary", () => {
    expect(nextInFlattenedOrder(outline, "l2")).toBe("l3");
  });

  it("returns null for the last lesson", () => {
    expect(nextInFlattenedOrder(outline, "l4")).toBeNull();
  });

  it("returns null for an unknown lesson id", () => {
    expect(nextInFlattenedOrder(outline, "does-not-exist")).toBeNull();
  });

  it("returns null for a single-lesson course", () => {
    const single = makeOutline({
      chapters: [makeChapter({ lessons: [makeLesson({ id: "only" })] })],
    });
    expect(nextInFlattenedOrder(single, "only")).toBeNull();
  });
});

describe("nextRecordedInFlattenedOrder", () => {
  it("skips one unrecorded lesson to reach the next recorded lesson", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          lessons: [
            makeLesson({ id: "l1", hasVideo: true }),
            makeLesson({ id: "l2", hasVideo: false }),
            makeLesson({ id: "l3", hasVideo: true }),
          ],
        }),
      ],
    });

    expect(nextRecordedInFlattenedOrder(outline, "l1")).toBe("l3");
  });

  it("skips multiple consecutive unrecorded lessons, including across a chapter boundary", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          lessons: [
            makeLesson({ id: "l1", hasVideo: true }),
            makeLesson({ id: "l2", hasVideo: false }),
          ],
        }),
        makeChapter({
          id: "c2",
          lessons: [
            makeLesson({ id: "l3", hasVideo: false }),
            makeLesson({ id: "l4", hasVideo: true }),
          ],
        }),
      ],
    });

    expect(nextRecordedInFlattenedOrder(outline, "l1")).toBe("l4");
  });

  it("returns null when every lesson after current is unrecorded", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          lessons: [
            makeLesson({ id: "l1", hasVideo: true }),
            makeLesson({ id: "l2", hasVideo: false }),
            makeLesson({ id: "l3", hasVideo: false }),
          ],
        }),
      ],
    });

    expect(nextRecordedInFlattenedOrder(outline, "l1")).toBeNull();
  });

  it("returns null when current is the last lesson", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          lessons: [
            makeLesson({ id: "l1", hasVideo: true }),
            makeLesson({ id: "l2", hasVideo: true }),
          ],
        }),
      ],
    });

    expect(nextRecordedInFlattenedOrder(outline, "l2")).toBeNull();
  });

  it("returns null when currentLessonId is not found", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          lessons: [makeLesson({ id: "l1", hasVideo: true }), makeLesson({ id: "l2", hasVideo: true })],
        }),
      ],
    });

    expect(nextRecordedInFlattenedOrder(outline, "does-not-exist")).toBeNull();
  });

  it("returns the immediate next lesson when it is already recorded", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          lessons: [
            makeLesson({ id: "l1", hasVideo: true }),
            makeLesson({ id: "l2", hasVideo: true }),
          ],
        }),
      ],
    });

    expect(nextRecordedInFlattenedOrder(outline, "l1")).toBe("l2");
  });
});

describe("formatLessonDuration", () => {
  it("returns null for null", () => {
    expect(formatLessonDuration(null)).toBeNull();
  });

  it("returns null for 0", () => {
    expect(formatLessonDuration(0)).toBeNull();
  });

  it("returns null for negative values", () => {
    expect(formatLessonDuration(-5)).toBeNull();
  });

  it("returns null for NaN", () => {
    expect(formatLessonDuration(Number.NaN)).toBeNull();
  });

  it("returns null for Infinity", () => {
    expect(formatLessonDuration(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("formats 720 seconds as '12 นาที'", () => {
    expect(formatLessonDuration(720)).toBe("12 นาที");
  });

  it("formats a positive sub-minute value as '1 นาที' (never 0 นาที)", () => {
    expect(formatLessonDuration(30)).toBe("1 นาที");
  });

  it("rounds 90 seconds to '2 นาที'", () => {
    expect(formatLessonDuration(90)).toBe("2 นาที");
  });

  it("uses Thai units, never a Latin abbreviation", () => {
    expect(formatLessonDuration(720)).not.toMatch(/min|[a-z]/i);
  });
});

describe("formatTotalDuration", () => {
  it("returns null for null", () => {
    expect(formatTotalDuration(null)).toBeNull();
  });

  it("returns null for 0", () => {
    expect(formatTotalDuration(0)).toBeNull();
  });

  it("returns null for negative values", () => {
    expect(formatTotalDuration(-100)).toBeNull();
  });

  it("returns null for non-finite values", () => {
    expect(formatTotalDuration(Number.NaN)).toBeNull();
    expect(formatTotalDuration(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("formats 2700 seconds as '45 นาที'", () => {
    expect(formatTotalDuration(2700)).toBe("45 นาที");
  });

  it("formats a positive sub-minute value as '1 นาที'", () => {
    expect(formatTotalDuration(30)).toBe("1 นาที");
  });

  it("formats 3720 seconds as '1 ชม. 2 นาที'", () => {
    expect(formatTotalDuration(3720)).toBe("1 ชม. 2 นาที");
  });

  it("formats 7200 seconds as '2 ชม.' (omits a 0-minute remainder)", () => {
    expect(formatTotalDuration(7200)).toBe("2 ชม.");
  });

  it("formats 3600 seconds as '1 ชม.'", () => {
    expect(formatTotalDuration(3600)).toBe("1 ชม.");
  });

  it("uses Thai units, never a Latin abbreviation", () => {
    expect(formatTotalDuration(3720)).not.toMatch(/[a-z]/i);
  });
});

describe("formatDurationOrZero", () => {
  it("renders an explicit zero where formatTotalDuration would hide it", () => {
    expect(formatTotalDuration(0)).toBeNull();
    expect(formatDurationOrZero(0)).toBe("0 นาที");
  });

  it("translates the zero label too, rather than leaving an English '0m'", () => {
    expect(formatDurationOrZero(0)).not.toMatch(/[a-z]/i);
  });

  it("defers to formatTotalDuration for any positive duration", () => {
    expect(formatDurationOrZero(3720)).toBe("1 ชม. 2 นาที");
  });

  it("treats a negative duration as zero rather than leaking null", () => {
    expect(formatDurationOrZero(-5)).toBe("0 นาที");
  });
});

describe("sumKnownDurations", () => {
  it("returns null when every lesson's durationSeconds is null", () => {
    const lessons = [
      makeLesson({ durationSeconds: null }),
      makeLesson({ durationSeconds: null }),
    ];
    expect(sumKnownDurations(lessons)).toBeNull();
  });

  it("returns the sum of known durations, ignoring nulls", () => {
    const lessons = [
      makeLesson({ durationSeconds: 100 }),
      makeLesson({ durationSeconds: null }),
      makeLesson({ durationSeconds: 200 }),
    ];
    expect(sumKnownDurations(lessons)).toBe(300);
  });

  it("returns null for an empty list", () => {
    expect(sumKnownDurations([])).toBeNull();
  });
});

describe("deriveContinueAction", () => {
  const started = (id: string, when: string, completed = false): OutlineLesson =>
    makeLesson({
      id,
      progress: {
        positionSeconds: 15,
        completed,
        updatedAt: new Date(when),
      },
    });

  it("labels the button 'Start' and targets the first lesson when nothing is started", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [makeLesson({ id: "l1" }), makeLesson({ id: "l2" })],
        }),
      ],
    });

    expect(deriveContinueAction(outline)).toEqual({ lessonId: "l1", label: "Start" });
  });

  it("resumes the most-recently-active lesson while it is still in progress", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [
            started("l1", "2026-01-01T00:00:00Z"),
            started("l2", "2026-06-01T00:00:00Z"),
          ],
        }),
      ],
    });

    expect(deriveContinueAction(outline)).toEqual({ lessonId: "l2", label: "Continue" });
  });

  it("advances to the next lesson when the most-recent lesson is completed (the bug fix)", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [
            started("l1", "2026-06-01T00:00:00Z", true), // finished, most recent
            makeLesson({ id: "l2" }), // never started
          ],
        }),
      ],
    });

    expect(deriveContinueAction(outline)).toEqual({ lessonId: "l2", label: "Continue" });
  });

  it("advances across a chapter boundary to the next lesson", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          id: "c1",
          lessons: [started("l1", "2026-06-01T00:00:00Z", true)],
        }),
        makeChapter({
          id: "c2",
          lessons: [makeLesson({ id: "l2" })],
        }),
      ],
    });

    expect(deriveContinueAction(outline)).toEqual({ lessonId: "l2", label: "Continue" });
  });

  it("falls back to resuming the completed lesson when it is the last one in the course", () => {
    const outline = makeOutline({
      chapters: [
        makeChapter({
          lessons: [
            started("l1", "2026-01-01T00:00:00Z", true),
            started("l2", "2026-06-01T00:00:00Z", true), // last lesson, most recent, done
          ],
        }),
      ],
    });

    expect(deriveContinueAction(outline)).toEqual({ lessonId: "l2", label: "Continue" });
  });

  it("returns a null target (no button) for an empty course", () => {
    expect(deriveContinueAction(makeOutline({ chapters: [] }))).toEqual({
      lessonId: null,
      label: "Start",
    });
  });
});
