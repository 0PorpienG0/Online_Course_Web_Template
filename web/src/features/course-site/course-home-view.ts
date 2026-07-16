/**
 * Pure view-model for the course-home board (Phase 5).
 *
 * The shipped course-home page throws data away: it renders a lesson row's
 * title and duration but drops `positionSeconds`, computes no chapter-level
 * completion, and never shows `updatedAt`. Locked decision Q5 puts exactly
 * that discarded data on screen — a per-lesson watched meter, chapter rollups,
 * last-watched recency, and an unmistakable in-list resume target — so this
 * module derives all of it ONCE and the variant sets stay dumb presentation.
 * No variant should re-branch on outline/progress shape inside JSX.
 *
 * No Prisma, no I/O, no React, no server-only imports. Composes the shared
 * derivations in src/features/player/outline-core.ts and the budget buckets in
 * src/features/video-protect/watch-budget.ts rather than restating them.
 */
import {
  deriveContinueAction,
  deriveOutlineSummary,
  flattenLessons,
  formatDurationOrZero,
  formatTotalDuration,
  sumKnownDurations,
  type CourseOutline,
  type OutlineLesson,
} from "@/features/player/outline-core";
import {
  remainingSeconds,
  watchBudgetMeterColor,
  type WatchBudgetMeterColor,
} from "@/features/video-protect/watch-budget";

/** One course plus the viewer's enrollment — everything the page has to render. */
export interface CourseHomeInput {
  outline: CourseOutline;
  thumbnailUrl: string | null;
  expiresAt: Date | null;
  watchSecondsUsed: number;
  watchCapSeconds: number | null;
}

/** The page's single call to action. */
export interface ResumeAction {
  lessonId: string;
  label: "Start" | "Continue";
}

export interface CourseHeaderView {
  slug: string;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  chapterCount: number;
  lessonCount: number;
  completedCount: number;
  percentComplete: number; // 0..100 integer; 0 when lessonCount === 0
  courseTotalLabel: string | null; // null when no lesson duration is known
  /** Lessons not yet finished. 0 for a completed course, never negative. */
  remainingCount: number;
  /**
   * Total known duration of the UNFINISHED lessons, or null when there is
   * nothing honest to report — no lesson left, or none of the remaining
   * lessons has a known duration. Never "0 นาที": a finished course has no
   * remaining time, and a zero would read as a drained budget rather than a
   * completed course.
   */
  remainingDurationLabel: string | null;
  resume: ResumeAction | null; // null only for an empty course
  lastWatchedAt: Date | null; // null = never watched
  lastWatchedLabel: string | null; // Thai relative bucket; null = never watched
  // Raw enrollment numbers, passed through for variants that want to phrase
  // access/budget themselves rather than take the derived `budget` block.
  expiresAt: Date | null;
  watchSecondsUsed: number;
  watchCapSeconds: number | null;
}

export interface OutlineLessonView extends OutlineLesson {
  /**
   * 0..1 progress through this lesson's video, or `null` when there is no
   * honest fraction to draw: completed (the checkmark carries it), unknown
   * duration (no denominator), or never started. Null means "render no
   * meter" — never a 0% meter, which reads as a stalled lesson.
   */
  watchedFraction: number | null;
  /** True for exactly one lesson: the target of the page's resume CTA. */
  isResumeTarget: boolean;
}

export interface OutlineChapterView {
  id: string;
  title: string;
  order: number;
  lessons: OutlineLessonView[];
  completedCount: number;
  totalCount: number;
  percentComplete: number; // 0..100 integer; 0 for an empty chapter
  durationLabel: string | null;
}

/**
 * The watch-time budget's drain meter. `null` for an uncapped enrollment —
 * there is no budget to report.
 *
 * This is NOT content progress and is never a fraction of course length: a 4h
 * course with a 2h cap is not "50% done" in any sense this block expresses.
 * It only ever compares time watched against time allotted.
 */
export interface WatchBudgetView {
  usedSeconds: number; // clamped to the cap
  capSeconds: number;
  remainingSeconds: number;
  usedPercent: number; // 0..100 integer
  usedLabel: string;
  capLabel: string;
  remainingLabel: string;
  /** Drain bucket: green -> amber -> red as the budget is consumed. */
  tone: WatchBudgetMeterColor;
}

export interface CourseHomeView {
  header: CourseHeaderView;
  chapters: OutlineChapterView[];
  budget: WatchBudgetView | null;
  resumeLessonId: string | null;
}

const SECONDS_PER_DAY = 24 * 60 * 60;

function percent(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

/**
 * Thai relative recency, bucketed rather than exact: a learner wants "a couple
 * of days ago", not a timestamp. Buckets widen as they age (days -> weeks ->
 * months) because precision stops mattering the further back you go.
 *
 * A future `date` (clock skew between the server and a stale progress row)
 * yields a negative elapsed time; it clamps to "today" rather than counting
 * backwards.
 */
export function formatLastWatched(date: Date, now: Date): string {
  const elapsedDays = Math.max(0, (now.getTime() - date.getTime()) / 1000 / SECONDS_PER_DAY);

  if (elapsedDays < 1) return "วันนี้";
  if (elapsedDays < 2) return "เมื่อวาน";
  if (elapsedDays < 7) return `${Math.floor(elapsedDays)} วันก่อน`;
  if (elapsedDays < 28) return `${Math.floor(elapsedDays / 7)} สัปดาห์ก่อน`;

  return `${Math.floor(elapsedDays / 28)} เดือนก่อน`;
}

/**
 * The fraction of this lesson's video already watched, or null when no honest
 * meter can be drawn. See `OutlineLessonView.watchedFraction`.
 */
function deriveWatchedFraction(lesson: OutlineLesson): number | null {
  const { durationSeconds, progress } = lesson;

  if (progress.completed) return null;
  if (durationSeconds === null || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return null;
  }
  if (progress.positionSeconds <= 0) return null;

  // A resume position can sit slightly past the recorded duration (the two are
  // written by different beats); clamp so no meter overflows its rail.
  return Math.min(1, progress.positionSeconds / durationSeconds);
}

/** The most recent `updatedAt` across every lesson, or null if none was started. */
function deriveLastWatchedAt(lessons: OutlineLesson[]): Date | null {
  let latest: Date | null = null;

  for (const lesson of lessons) {
    const { updatedAt } = lesson.progress;
    if (updatedAt === null) continue;
    if (latest === null || updatedAt.getTime() > latest.getTime()) {
      latest = updatedAt;
    }
  }

  return latest;
}

function deriveBudget(input: CourseHomeInput): WatchBudgetView | null {
  const { watchSecondsUsed, watchCapSeconds } = input;
  if (watchCapSeconds === null) return null;

  // A heartbeat credits atomically and can push watchSecondsUsed slightly past
  // the cap on the final over-crediting beat. Clamp the displayed "used" so the
  // line never reads higher than the allotment; `remainingSeconds` already
  // clamps its own floor at 0.
  const usedSeconds = Math.min(watchSecondsUsed, watchCapSeconds);
  const left = remainingSeconds(watchSecondsUsed, watchCapSeconds) ?? 0;

  // A zero-second cap has no room to "use" at all: treat it as fully drained
  // rather than dividing by zero.
  const usedFraction = watchCapSeconds === 0 ? 1 : usedSeconds / watchCapSeconds;

  return {
    usedSeconds,
    capSeconds: watchCapSeconds,
    remainingSeconds: left,
    usedPercent: Math.round(usedFraction * 100),
    usedLabel: formatDurationOrZero(usedSeconds),
    capLabel: formatDurationOrZero(watchCapSeconds),
    remainingLabel: formatDurationOrZero(left),
    tone: watchBudgetMeterColor(usedFraction),
  };
}

/**
 * Derives the whole course-home view-model: header aggregates, enriched
 * chapter/lesson tree, and the watch-budget block.
 *
 * `now` is injected (defaulting to the real clock) so the recency bucket is
 * testable and so a server render can pass one consistent instant.
 */
export function deriveCourseHomeView(
  input: CourseHomeInput,
  now: Date = new Date(),
): CourseHomeView {
  const { outline } = input;
  const lessons = flattenLessons(outline);
  const { completedCount } = deriveOutlineSummary(outline);

  const action = deriveContinueAction(outline);
  const resumeLessonId = action.lessonId;
  const resume: ResumeAction | null =
    resumeLessonId === null ? null : { lessonId: resumeLessonId, label: action.label };

  const lastWatchedAt = deriveLastWatchedAt(lessons);

  const unfinished = lessons.filter((lesson) => !lesson.progress.completed);

  const chapters: OutlineChapterView[] = outline.chapters.map((chapter) => {
    const chapterCompleted = chapter.lessons.filter((lesson) => lesson.progress.completed).length;

    return {
      id: chapter.id,
      title: chapter.title,
      order: chapter.order,
      lessons: chapter.lessons.map((lesson) => ({
        ...lesson,
        watchedFraction: deriveWatchedFraction(lesson),
        isResumeTarget: lesson.id === resumeLessonId,
      })),
      completedCount: chapterCompleted,
      totalCount: chapter.lessons.length,
      percentComplete: percent(chapterCompleted, chapter.lessons.length),
      durationLabel: formatTotalDuration(sumKnownDurations(chapter.lessons)),
    };
  });

  return {
    header: {
      slug: outline.slug,
      title: outline.title,
      description: outline.description,
      thumbnailUrl: input.thumbnailUrl,
      chapterCount: outline.chapters.length,
      lessonCount: lessons.length,
      completedCount,
      percentComplete: percent(completedCount, lessons.length),
      courseTotalLabel: formatTotalDuration(sumKnownDurations(lessons)),
      remainingCount: unfinished.length,
      // formatTotalDuration already returns null for a non-positive total, so
      // an all-unknown remainder and a finished course both collapse to null
      // without a special case here.
      remainingDurationLabel: formatTotalDuration(sumKnownDurations(unfinished)),
      resume,
      lastWatchedAt,
      lastWatchedLabel: lastWatchedAt === null ? null : formatLastWatched(lastWatchedAt, now),
      expiresAt: input.expiresAt,
      watchSecondsUsed: input.watchSecondsUsed,
      watchCapSeconds: input.watchCapSeconds,
    },
    chapters,
    budget: deriveBudget(input),
    resumeLessonId,
  };
}
