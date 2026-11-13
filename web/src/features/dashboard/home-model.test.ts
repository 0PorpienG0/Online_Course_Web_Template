import { describe, expect, it } from "vitest";

import type { CourseOutline, OutlineLesson } from "@/features/player/outline-core";
import type { EnrolledCourse } from "./enrolled-course";
import {
  HISTORY_LIMIT,
  buildHomeCourseCard,
  buildHomeModel,
  formatClock,
  formatHomeDate,
  formatWatchedAt,
  greetingFor,
  splitWatched,
  watchedSecondsOf,
} from "./home-model";

const NOW = new Date("2026-11-13T12:00:00Z"); // 19:00 in Bangkok

function lesson(
  id: string,
  opts: { duration?: number | null; position?: number; completed?: boolean; at?: string | null } = {},
): OutlineLesson {
  return {
    id,
    title: `Lesson ${id}`,
    order: 0,
    durationSeconds: opts.duration === undefined ? 600 : opts.duration,
    isPreview: false,
    hasVideo: true,
    progress: {
      positionSeconds: opts.position ?? 0,
      completed: opts.completed ?? false,
      updatedAt: opts.at ? new Date(opts.at) : null,
    },
  };
}

function course(
  slug: string,
  chapters: OutlineLesson[][],
  opts: { expiresAt?: Date | null; enrolledAt?: Date } = {},
): EnrolledCourse {
  const outline: CourseOutline = {
    courseId: `id-${slug}`,
    slug,
    title: `Course ${slug}`,
    description: null,
    chapters: chapters.map((lessons, i) => ({ id: `${slug}-ch${i}`, title: `Chapter ${i + 1}`, order: i, lessons })),
  };
  return {
    outline,
    thumbnailUrl: null,
    enrolledAt: opts.enrolledAt ?? new Date("2026-01-01T00:00:00Z"),
    expiresAt: opts.expiresAt ?? null,
  };
}

describe("watchedSecondsOf", () => {
  it("counts a completed lesson as its full length", () => {
    expect(watchedSecondsOf(lesson("a", { duration: 600, position: 10, completed: true }))).toBe(600);
  });
  it("caps an in-progress position at the lesson length", () => {
    expect(watchedSecondsOf(lesson("a", { duration: 600, position: 900 }))).toBe(600);
    expect(watchedSecondsOf(lesson("a", { duration: 600, position: 120 }))).toBe(120);
  });
  it("falls back to the position when the length is unknown", () => {
    expect(watchedSecondsOf(lesson("a", { duration: null, position: 75 }))).toBe(75);
  });
});

describe("buildHomeCourseCard", () => {
  it("Start: nothing watched yet → first lesson, 'Start with'", () => {
    const card = buildHomeCourseCard(course("c", [[lesson("1"), lesson("2")]]), NOW);
    expect(card.action).toEqual({ lessonId: "1", label: "Start" });
    expect(card.note).toBe("Start with: Lesson 1");
    expect(card.pct).toBe(0);
  });

  it("Continue: resumes the most recent unfinished lesson", () => {
    const card = buildHomeCourseCard(
      course("c", [[lesson("1", { completed: true, at: "2026-11-10T00:00:00Z" }), lesson("2", { position: 30, at: "2026-11-12T00:00:00Z" })]]),
      NOW,
    );
    expect(card.action).toEqual({ lessonId: "2", label: "Continue" });
    expect(card.note).toBe("Next: Lesson 2");
    expect(card.pct).toBe(50);
    expect(card.completedCount).toBe(1);
  });

  it("Review: a finished course goes back to its first lesson", () => {
    const card = buildHomeCourseCard(
      course("c", [[lesson("1", { completed: true, at: "2026-11-10T00:00:00Z" }), lesson("2", { completed: true, at: "2026-11-11T00:00:00Z" })]]),
      NOW,
    );
    expect(card.finished).toBe(true);
    expect(card.action).toEqual({ lessonId: "1", label: "Review" });
    expect(card.note).toBe("All 2 lessons done");
  });

  it("an expired enrollment has no button", () => {
    const card = buildHomeCourseCard(
      course("c", [[lesson("1")]], { expiresAt: new Date("2026-11-01T00:00:00Z") }),
      NOW,
    );
    expect(card.expired).toBe(true);
    expect(card.action).toBeNull();
    expect(card.note).toBe("Access has ended");
  });

  it("a course with no lessons has no button and no progress", () => {
    const card = buildHomeCourseCard(course("c", []), NOW);
    expect(card.action).toBeNull();
    expect(card.note).toBe("No lessons yet");
    expect(card.pct).toBe(0);
  });
});

describe("buildHomeModel", () => {
  const recent = course("recent", [
    [lesson("r1", { completed: true, at: "2026-11-13T10:00:00Z" }), lesson("r2", { position: 120, duration: 600, at: "2026-11-13T11:00:00Z" })],
    [lesson("r3"), lesson("r4", { completed: true, at: "2026-11-01T00:00:00Z" }), lesson("r5"), lesson("r6")],
  ]);
  const older = course("older", [[lesson("o1", { position: 60, at: "2026-11-05T00:00:00Z" })]]);
  const expired = course("expired", [[lesson("e1", { position: 90, at: "2026-11-13T11:30:00Z" })]], {
    expiresAt: new Date("2026-11-02T00:00:00Z"),
  });

  it("orders course cards by last activity", () => {
    const model = buildHomeModel([older, expired, recent], NOW);
    expect(model.courses.map((c) => c.slug)).toEqual(["expired", "recent", "older"]);
  });

  it("never makes an expired course the Continue hero", () => {
    const model = buildHomeModel([older, expired, recent], NOW);
    expect(model.continue?.course.slug).toBe("recent");
  });

  it("describes the Continue lesson: chapter, position across the course, time left, up next", () => {
    const hero = buildHomeModel([recent], NOW).continue!;
    expect(hero.lesson).toMatchObject({ id: "r2", chapterNumber: 1, lessonNumber: 2, positionSeconds: 120, durationSeconds: 600 });
    expect(hero.label).toBe("Continue");
    expect(hero.minutesLeft).toBe(8);
    expect(hero.total).toBe(6);
    expect(hero.completedCount).toBe(2);
    expect(hero.pct).toBe(33);
    // Skips the completed r4; at most three.
    expect(hero.upNext.map((l) => [l.id, l.lessonNumber])).toEqual([
      ["r3", 3],
      ["r5", 5],
      ["r6", 6],
    ]);
  });

  it("has no hero when every enrollment has expired", () => {
    expect(buildHomeModel([expired], NOW).continue).toBeNull();
  });

  it("lists watch history newest first, skipping expired courses and untouched lessons", () => {
    const model = buildHomeModel([older, expired, recent], NOW);
    expect(model.history.map((h) => h.lessonId)).toEqual(["r2", "r1", "o1", "r4"]);
    expect(model.history[0]).toMatchObject({ courseSlug: "recent", lessonNumber: 2, completed: false });
  });

  it("caps watch history", () => {
    const many = course(
      "many",
      [Array.from({ length: HISTORY_LIMIT + 5 }, (_, i) => lesson(`m${i}`, { position: 5, at: `2026-11-0${(i % 9) + 1}T00:00:00Z` }))],
    );
    expect(buildHomeModel([many], NOW).history).toHaveLength(HISTORY_LIMIT);
  });

  it("totals watched time, lessons and course states from real progress", () => {
    const { stats } = buildHomeModel([older, expired, recent], NOW);
    // recent: 600 + 120 + 600; older: 60; expired: 90
    expect(stats.watchedSeconds).toBe(1470);
    expect(stats.lessonsCompleted).toBe(2);
    expect(stats.totalLessons).toBe(8);
    expect(stats.coursesInProgress).toBe(3);
    expect(stats.coursesCompleted).toBe(0);
    expect(stats.byCourse.map((c) => [c.slug, c.seconds])).toEqual([
      ["recent", 1320],
      ["expired", 90],
      ["older", 60],
    ]);
  });

  it("handles no courses at all", () => {
    const model = buildHomeModel([], NOW);
    expect(model).toEqual({
      continue: null,
      courses: [],
      history: [],
      stats: { watchedSeconds: 0, lessonsCompleted: 0, totalLessons: 0, coursesInProgress: 0, coursesCompleted: 0, byCourse: [] },
    });
  });
});

describe("formatting (Bangkok clock)", () => {
  it("greets by the Bangkok hour, not the server's", () => {
    expect(greetingFor(new Date("2026-11-13T01:00:00Z"))).toBe("Good morning"); // 08:00
    expect(greetingFor(new Date("2026-11-13T07:00:00Z"))).toBe("Good afternoon"); // 14:00
    expect(greetingFor(NOW)).toBe("Good evening"); // 19:00
    expect(greetingFor(new Date("2026-11-12T20:00:00Z"))).toBe("Good evening"); // 03:00
  });

  it("formats the header date", () => {
    expect(formatHomeDate(NOW)).toBe("Friday 13 November");
  });

  it("labels when a lesson was watched", () => {
    expect(formatWatchedAt(new Date("2026-11-13T12:40:00Z"), new Date("2026-11-13T13:00:00Z"))).toBe("Today, 19:40");
    expect(formatWatchedAt(new Date("2026-11-12T05:00:00Z"), NOW)).toBe("Yesterday");
    expect(formatWatchedAt(new Date("2026-11-08T05:00:00Z"), NOW)).toBe("Sun 8 Nov");
  });

  it("formats clock times", () => {
    expect(formatClock(462)).toBe("7:42");
    expect(formatClock(5)).toBe("0:05");
    expect(formatClock(3725)).toBe("1:02:05");
  });

  it("switches watched time to hours past two hours", () => {
    expect(splitWatched(90 * 60)).toEqual({ value: 90, unit: "min" });
    expect(splitWatched(150 * 60)).toEqual({ value: 2.5, unit: "hr" });
  });
});
