import { describe, expect, it } from "vitest";

import { courseHomeFresh, courseHomePrimary } from "./_fixtures";
import { deriveCourseHomeView, formatLastWatched } from "./_derive";

// The course-home board's derive is the Phase 5 "taste spine" (locked decision
// Q5): it surfaces the data the current page discards — per-lesson watched
// fraction, chapter-level completion, last-watched recency, and an explicit
// in-list resume target — so the three variant sets stay dumb presentation and
// never re-branch on outline/progress shape inside JSX.
//
// `now` is injected everywhere. The recency buckets are the only clock-
// dependent output, and a test that read the real clock would rot the day the
// fixture dates aged past a bucket edge.
const NOW = new Date("2026-07-15T12:00:00+07:00");

describe("deriveCourseHomeView — header aggregates", () => {
  const view = deriveCourseHomeView(courseHomePrimary, NOW);

  it("carries the course identity straight through from the outline", () => {
    expect(view.header.slug).toBe("english-grammar-intensive");
    expect(view.header.title).toBe(courseHomePrimary.outline.title);
    expect(view.header.description).toBe(courseHomePrimary.outline.description);
    expect(view.header.thumbnailUrl).toBeNull();
  });

  it("counts chapters and lessons across the whole tree", () => {
    expect(view.header.chapterCount).toBe(2);
    expect(view.header.lessonCount).toBe(5);
    expect(view.header.completedCount).toBe(1);
  });

  it("derives course completion as a 0..100 integer percent", () => {
    // 1 of 5 lessons completed.
    expect(view.header.percentComplete).toBe(20);
  });

  it("totals only the KNOWN lesson durations", () => {
    // 720 + 900 + 1080 = 2700s; the two null-duration lessons are skipped
    // rather than counted as zero.
    expect(view.header.courseTotalLabel).toBe("45 นาที");
  });

  it("passes the enrollment's expiry and budget numbers through untouched", () => {
    expect(view.header.expiresAt).toEqual(courseHomePrimary.expiresAt);
    expect(view.header.watchSecondsUsed).toBe(3600);
    expect(view.header.watchCapSeconds).toBe(7200);
  });

  // The header's metadata tier ranks ONE fact and demotes the rest, and the
  // three directions disagree about which fact leads — one leads with work
  // done, one with work left. "Left" is not the arithmetic inverse of the
  // course total in the way "done" is: only the UNFINISHED lessons' known
  // durations count toward it, so it is derived here rather than subtracted in
  // a component.
  it("counts the lessons still left to finish", () => {
    // 5 lessons, 1 completed.
    expect(view.header.remainingCount).toBe(4);
  });

  it("totals only the known durations of the lessons NOT yet finished", () => {
    // Completed lesson is 720s; known durations total 2700s. The remaining
    // known durations are 900 + 1080 = 1980s -> 33 นาที. The two lessons with
    // an unknown duration are skipped, not counted as zero.
    expect(view.header.remainingDurationLabel).toBe("33 นาที");
  });
});

describe("deriveCourseHomeView — a fully-finished course", () => {
  const finished: typeof courseHomePrimary = {
    ...courseHomePrimary,
    outline: {
      ...courseHomePrimary.outline,
      chapters: courseHomePrimary.outline.chapters.map((chapter) => ({
        ...chapter,
        lessons: chapter.lessons.map((lesson) => ({
          ...lesson,
          progress: { ...lesson.progress, completed: true },
        })),
      })),
    },
  };

  it("reports nothing remaining rather than a negative or a stale count", () => {
    const view = deriveCourseHomeView(finished, NOW);

    expect(view.header.remainingCount).toBe(0);
    expect(view.header.percentComplete).toBe(100);
  });

  it("hides the remaining-duration label entirely when no lesson is left", () => {
    const view = deriveCourseHomeView(finished, NOW);

    // null, not "0 นาที": a finished course has no remaining time to report,
    // and "0 นาที เหลืออีก" reads as a drained budget rather than a win.
    expect(view.header.remainingDurationLabel).toBeNull();
  });
});

describe("deriveCourseHomeView — the resume target", () => {
  it("resumes the most-recently-active unfinished lesson, labelled Continue", () => {
    const view = deriveCourseHomeView(courseHomePrimary, NOW);

    expect(view.header.resume).toEqual({
      lessonId: "ls-1a1111a1-1111-4111-8111-111111111112",
      label: "Continue",
    });
    expect(view.resumeLessonId).toBe("ls-1a1111a1-1111-4111-8111-111111111112");
  });

  it("marks exactly ONE lesson in the tree as the resume target", () => {
    const view = deriveCourseHomeView(courseHomePrimary, NOW);
    const flagged = view.chapters
      .flatMap((chapter) => chapter.lessons)
      .filter((lesson) => lesson.isResumeTarget);

    expect(flagged.map((lesson) => lesson.id)).toEqual([
      "ls-1a1111a1-1111-4111-8111-111111111112",
    ]);
  });

  it("starts at the first lesson, labelled Start, when nothing has been watched", () => {
    const view = deriveCourseHomeView(courseHomeFresh, NOW);

    expect(view.header.resume).toEqual({
      lessonId: "ls-5e5555e5-5555-4555-8555-555555555511",
      label: "Start",
    });
  });
});

describe("deriveCourseHomeView — per-lesson watched fraction", () => {
  const view = deriveCourseHomeView(courseHomePrimary, NOW);
  const lessons = view.chapters.flatMap((chapter) => chapter.lessons);
  const byId = (id: string) => lessons.find((lesson) => lesson.id === id)!;

  it("is position/duration for a mid-scrub lesson with a known duration", () => {
    // 410 of 900 seconds watched.
    expect(byId("ls-1a1111a1-1111-4111-8111-111111111112").watchedFraction).toBeCloseTo(
      410 / 900,
      5,
    );
  });

  it("is null for a completed lesson (the checkmark says it, not a full bar)", () => {
    expect(byId("ls-1a1111a1-1111-4111-8111-111111111111").watchedFraction).toBeNull();
  });

  it("is null when the duration is unknown — a meter needs a denominator", () => {
    // Mid-scrub (340s in) but durationSeconds is null: there is no honest
    // fraction to draw, so the meter must degrade to absent, never to 0%.
    expect(byId("ls-1a1111a1-1111-4111-8111-111111111113").watchedFraction).toBeNull();
  });

  it("is null for a lesson that was never started", () => {
    expect(byId("ls-1a1111a1-1111-4111-8111-111111111121").watchedFraction).toBeNull();
  });

  it("keeps the lesson's own fields (title, duration, hasVideo) intact", () => {
    const comingSoon = byId("ls-1a1111a1-1111-4111-8111-111111111122");

    expect(comingSoon.hasVideo).toBe(false);
    expect(comingSoon.title).toBe("คำศัพท์วิชาการ ชุดที่ 1");
    expect(comingSoon.watchedFraction).toBeNull();
  });
});

describe("deriveCourseHomeView — chapter rollups", () => {
  const view = deriveCourseHomeView(courseHomePrimary, NOW);

  it("rolls completion up per chapter, independently of the course total", () => {
    expect(view.chapters[0].completedCount).toBe(1);
    expect(view.chapters[0].totalCount).toBe(3);
    expect(view.chapters[0].percentComplete).toBe(33);

    expect(view.chapters[1].completedCount).toBe(0);
    expect(view.chapters[1].totalCount).toBe(2);
    expect(view.chapters[1].percentComplete).toBe(0);
  });

  it("totals each chapter's known durations", () => {
    expect(view.chapters[0].durationLabel).toBe("27 นาที"); // 720 + 900
    expect(view.chapters[1].durationLabel).toBe("18 นาที"); // 1080 (+ one unknown)
  });

  it("keeps the chapter's identity and lesson order", () => {
    expect(view.chapters[0].id).toBe("ch-1a1111a1-1111-4111-8111-111111111101");
    expect(view.chapters[0].title).toBe(courseHomePrimary.outline.chapters[0].title);
    expect(view.chapters[0].lessons.map((lesson) => lesson.order)).toEqual([0, 1, 2]);
  });
});

describe("deriveCourseHomeView — the watch-time budget", () => {
  it("derives the drain meter from used vs. cap", () => {
    const { budget } = deriveCourseHomeView(courseHomePrimary, NOW);

    expect(budget).not.toBeNull();
    expect(budget!.usedSeconds).toBe(3600);
    expect(budget!.capSeconds).toBe(7200);
    expect(budget!.remainingSeconds).toBe(3600);
    expect(budget!.usedPercent).toBe(50);
    expect(budget!.usedLabel).toBe("1 ชม.");
    expect(budget!.capLabel).toBe("2 ชม.");
    expect(budget!.remainingLabel).toBe("1 ชม.");
    expect(budget!.tone).toBe("green");
  });

  it("is null when the enrollment is uncapped — there is no budget to report", () => {
    expect(deriveCourseHomeView(courseHomeFresh, NOW).budget).toBeNull();
  });

  it("clamps an over-credited beat so 'used' never reads above the cap", () => {
    // A heartbeat credits atomically and can push watchSecondsUsed past the
    // cap on the final beat. The line must never read "2h 1m used of 2h".
    const { budget } = deriveCourseHomeView(
      { ...courseHomePrimary, watchSecondsUsed: 7260, watchCapSeconds: 7200 },
      NOW,
    );

    expect(budget!.usedSeconds).toBe(7200);
    expect(budget!.remainingSeconds).toBe(0);
    expect(budget!.usedPercent).toBe(100);
    expect(budget!.remainingLabel).toBe("0 นาที");
    expect(budget!.tone).toBe("red");
  });

  it("renders an explicit 0 นาที rather than hiding a fully-unused budget", () => {
    const { budget } = deriveCourseHomeView(
      { ...courseHomePrimary, watchSecondsUsed: 0, watchCapSeconds: 7200 },
      NOW,
    );

    expect(budget!.usedLabel).toBe("0 นาที");
    expect(budget!.usedPercent).toBe(0);
    expect(budget!.tone).toBe("green");
  });

  it("moves through the drain buckets at the documented edges", () => {
    const at = (used: number) =>
      deriveCourseHomeView(
        { ...courseHomePrimary, watchSecondsUsed: used, watchCapSeconds: 7200 },
        NOW,
      ).budget!.tone;

    expect(at(7200 * 0.69)).toBe("green");
    expect(at(7200 * 0.7)).toBe("amber"); // inclusive lower edge
    expect(at(7200 * 0.89)).toBe("amber");
    expect(at(7200 * 0.9)).toBe("red"); // inclusive lower edge
  });
});

describe("deriveCourseHomeView — last-watched recency", () => {
  it("reports the most recent activity across the whole course", () => {
    const view = deriveCourseHomeView(courseHomePrimary, NOW);

    // L2 (2026-07-13) is more recent than L1 (07-01) and L3 (07-05).
    expect(view.header.lastWatchedAt).toEqual(new Date("2026-07-13T09:00:00+07:00"));
    expect(view.header.lastWatchedLabel).toBe("2 วันก่อน");
  });

  it("has no recency at all when nothing was ever watched", () => {
    const view = deriveCourseHomeView(courseHomeFresh, NOW);

    expect(view.header.lastWatchedAt).toBeNull();
    expect(view.header.lastWatchedLabel).toBeNull();
    expect(view.header.percentComplete).toBe(0);
  });
});

describe("formatLastWatched — Thai relative buckets", () => {
  const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3600 * 1000);
  const daysAgo = (days: number) => hoursAgo(days * 24);

  it("reads today for anything inside the last 24 hours", () => {
    expect(formatLastWatched(NOW, NOW)).toBe("วันนี้");
    expect(formatLastWatched(hoursAgo(23), NOW)).toBe("วันนี้");
  });

  it("reads yesterday from 24 up to 48 hours ago", () => {
    expect(formatLastWatched(daysAgo(1), NOW)).toBe("เมื่อวาน");
    expect(formatLastWatched(hoursAgo(47), NOW)).toBe("เมื่อวาน");
  });

  it("counts whole days from 2 up to 7 days ago", () => {
    expect(formatLastWatched(daysAgo(2), NOW)).toBe("2 วันก่อน");
    expect(formatLastWatched(daysAgo(6), NOW)).toBe("6 วันก่อน");
  });

  it("counts whole weeks from 7 up to 28 days ago", () => {
    expect(formatLastWatched(daysAgo(7), NOW)).toBe("1 สัปดาห์ก่อน");
    expect(formatLastWatched(daysAgo(20), NOW)).toBe("2 สัปดาห์ก่อน");
    expect(formatLastWatched(daysAgo(27), NOW)).toBe("3 สัปดาห์ก่อน");
  });

  it("counts whole months from 28 days ago onward", () => {
    expect(formatLastWatched(daysAgo(28), NOW)).toBe("1 เดือนก่อน");
    expect(formatLastWatched(daysAgo(90), NOW)).toBe("3 เดือนก่อน");
  });

  it("treats a clock-skewed future timestamp as today, never a negative count", () => {
    expect(formatLastWatched(hoursAgo(-5), NOW)).toBe("วันนี้");
  });
});
