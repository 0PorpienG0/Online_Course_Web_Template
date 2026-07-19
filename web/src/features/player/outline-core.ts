/**
 * Pure course-outline data shape and derivations.
 *
 * No Prisma, no I/O, no React, no server-only imports. This module is the
 * shared source-of-truth for the course-outline data shape used by the
 * course detail page, its loader, and the watch page.
 */

/** Per-lesson progress projection. Defaults represent "never started". */
export interface OutlineLessonProgress {
  positionSeconds: number; // resume point; 0 when never started
  completed: boolean; // true when completedAt is set
  updatedAt: Date | null; // when progress last changed; null = never started
}

export interface OutlineLesson {
  id: string;
  title: string;
  order: number;
  durationSeconds: number | null; // null = unknown (never render "0 min")
  isPreview: boolean;
  // T6 — false when bunnyVideoId is still null (title-only lesson, PR-3
  // hasn't recorded a video yet). Drives the "coming soon" watch-page branch
  // and the outline row's not-ready marker.
  hasVideo: boolean;
  progress: OutlineLessonProgress;
}

export interface OutlineChapter {
  id: string;
  title: string;
  order: number;
  lessons: OutlineLesson[]; // already sorted by `order` ascending
}

export interface CourseOutline {
  courseId: string;
  slug: string;
  title: string;
  description: string | null;
  chapters: OutlineChapter[]; // already sorted by `order` ascending
}

export interface OutlineSummary {
  completedCount: number; // lessons with progress.completed === true
  total: number; // total lessons across all chapters
  continueLessonId: string | null; // most-recently-active lesson id; null if none started
}

/**
 * The fraction (0..1) of this lesson's video already watched, or `null` when
 * there is no honest fraction to draw: completed (a checkmark carries that
 * instead), unknown/non-positive duration (no denominator), or never started.
 * `null` means "render no meter" — never a 0% meter, which reads as a
 * stalled lesson.
 *
 * Shared derivation (moved from `course-home-view.ts`, decision 4 of the
 * Phase 5 redesign) so both the course-home outline and the watch-page rail
 * draw a lesson's watched-fraction meter from the same rule, off the same
 * `OutlineLesson` fields every caller already has (`durationSeconds`,
 * `progress`) — no extra prop/data-fetch needed.
 */
export function deriveWatchedFraction(lesson: OutlineLesson): number | null {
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

/**
 * Flattens the chapter/lesson tree in display order: chapters in array
 * order, then each chapter's lessons in array order. Callers guarantee the
 * arrays are already sorted by `order`; this function does not re-sort.
 */
export function flattenLessons(outline: CourseOutline): OutlineLesson[] {
  return outline.chapters.flatMap((chapter) => chapter.lessons);
}

/**
 * Derives summary counts and the "continue watching" lesson id from an
 * outline's progress data.
 */
export function deriveOutlineSummary(outline: CourseOutline): OutlineSummary {
  const lessons = flattenLessons(outline);

  let completedCount = 0;
  let continueLessonId: string | null = null;
  let latestUpdatedAt: number | null = null;

  for (const lesson of lessons) {
    if (lesson.progress.completed) {
      completedCount += 1;
    }

    const { updatedAt } = lesson.progress;
    if (updatedAt === null) {
      continue;
    }

    const timestamp = updatedAt.getTime();
    if (latestUpdatedAt === null || timestamp > latestUpdatedAt) {
      latestUpdatedAt = timestamp;
      continueLessonId = lesson.id;
    }
  }

  return {
    completedCount,
    total: lessons.length,
    continueLessonId,
  };
}

/** The course-home "Continue"/"Start" button state. */
export interface ContinueAction {
  /** Lesson to navigate to, or `null` when there is nothing to play. */
  lessonId: string | null;
  /** "Start" when the learner has not begun the course; "Continue" otherwise. */
  label: "Start" | "Continue";
}

/**
 * Derives the course-home primary button: where it links and what it says.
 *
 * - Nothing started yet  -> Start at the first lesson.
 * - Most-recent lesson still in progress -> Continue that lesson.
 * - Most-recent lesson completed -> Continue with the NEXT lesson (so finishing
 *   a lesson doesn't bounce the learner back to it); if it was the last lesson,
 *   fall back to that lesson.
 */
export function deriveContinueAction(outline: CourseOutline): ContinueAction {
  const lessons = flattenLessons(outline);
  if (lessons.length === 0) {
    return { lessonId: null, label: "Start" };
  }

  const { continueLessonId } = deriveOutlineSummary(outline);

  // No lesson has been started -> Start at the beginning.
  if (continueLessonId === null) {
    return { lessonId: lessons[0].id, label: "Start" };
  }

  const active = lessons.find((lesson) => lesson.id === continueLessonId);
  if (!active) {
    return { lessonId: lessons[0].id, label: "Continue" };
  }

  // Still in progress -> resume it.
  if (!active.progress.completed) {
    return { lessonId: active.id, label: "Continue" };
  }

  // Completed -> continue with the next lesson, or resume this one if it's last.
  const next = nextInFlattenedOrder(outline, active.id);
  return { lessonId: next ?? active.id, label: "Continue" };
}

/**
 * Returns the id of the lesson immediately after `currentLessonId` in
 * flattened order, or `null` if it's the last lesson or not found.
 */
export function nextInFlattenedOrder(
  outline: CourseOutline,
  currentLessonId: string,
): string | null {
  const lessons = flattenLessons(outline);
  const index = lessons.findIndex((lesson) => lesson.id === currentLessonId);

  if (index === -1 || index === lessons.length - 1) {
    return null;
  }

  return lessons[index + 1].id;
}

/**
 * Returns the id of the next PLAYABLE (`hasVideo === true`) lesson after
 * `currentLessonId` in flattened order, skipping over any unrecorded
 * ("coming soon") lessons in between. `null` if the current lesson isn't
 * found or no recorded lesson follows it.
 *
 * Design decision 8: in-fullscreen "Continue" must never dump the learner
 * on a dead/unplayable lesson card — fullscreen playback can only advance to
 * something actually watchable. When this returns `null`, the caller shows
 * "Course complete" instead of attempting to advance.
 */
export function nextRecordedInFlattenedOrder(
  outline: CourseOutline,
  currentLessonId: string,
): string | null {
  const lessons = flattenLessons(outline);
  const index = lessons.findIndex((lesson) => lesson.id === currentLessonId);

  if (index === -1) {
    return null;
  }

  for (let i = index + 1; i < lessons.length; i += 1) {
    if (lessons[i].hasVideo) {
      return lessons[i].id;
    }
  }

  return null;
}

// Durations are Thai-unit ("12 นาที", "1 ชม. 2 นาที"), not the English "12 min"
// / "1h 2m" these once emitted. This is the app's ~90%-Thai copy rule reaching
// the last place that broke it: these labels sit inline in Thai sentences and in
// Thai-density chips, where a Latin abbreviation reads as imported from another
// product. "ชม." is the standard Thai abbreviation for hours; minutes stay the
// full "นาที" (there is no idiomatic short form).

/**
 * Formats a single lesson's duration for display. Never renders "0 นาที":
 * unknown/non-positive/non-finite durations are omitted (null), and any
 * positive sub-minute duration rounds up to "1 นาที".
 */
export function formatLessonDuration(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }

  const minutes = Math.max(1, Math.round(seconds / 60));
  return `${minutes} นาที`;
}

/**
 * Formats a total duration (chapter or course) for display, e.g. "45 นาที",
 * "1 ชม. 2 นาที", or "2 ชม." (0-minute remainder omitted).
 */
export function formatTotalDuration(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }

  if (seconds < 3600) {
    const minutes = Math.max(1, Math.round(seconds / 60));
    return `${minutes} นาที`;
  }

  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return minutes === 0 ? `${hours} ชม.` : `${hours} ชม. ${minutes} นาที`;
}

/**
 * Like `formatTotalDuration`, but renders an explicit zero instead of `null`.
 *
 * `formatTotalDuration` hides non-positive durations so lesson and chapter rows
 * never print a meaningless "0 นาที". Budget and roster surfaces need the
 * opposite: there, zero is a real, expected state ("hasn't watched anything",
 * "budget fully used") and must appear rather than leak `null` into the DOM.
 *
 * This lives here, beside the formatter, because three call sites had each
 * hand-rolled `formatTotalDuration(s) ?? "0m"` — which meant the zero label was
 * the one duration string that never got translated with the rest.
 */
export function formatDurationOrZero(seconds: number): string {
  return formatTotalDuration(seconds) ?? "0 นาที";
}

/**
 * Sums the known (finite) `durationSeconds` values across lessons. Returns
 * `null` only when none are known, so callers can hide the total entirely.
 */
export function sumKnownDurations(lessons: OutlineLesson[]): number | null {
  const known = lessons
    .map((lesson) => lesson.durationSeconds)
    .filter((value): value is number => value !== null && Number.isFinite(value));

  if (known.length === 0) {
    return null;
  }

  return known.reduce((sum, value) => sum + value, 0);
}
