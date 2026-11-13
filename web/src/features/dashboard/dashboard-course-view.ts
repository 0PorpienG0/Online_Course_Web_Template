/**
 * Pure per-course view-model for the redesigned dashboard's premium
 * components (course cards, hero "continue" panel, etc.).
 *
 * The dashboard redesign surfaces richer per-course data than the plain
 * components (progress %, next-up lesson + its chapter, total duration,
 * expiry). This module is the single derivation those presentation
 * components consume, so the components themselves stay dumb — no branching
 * on outline/progress shape inside JSX.
 *
 * No Prisma, no I/O, no React, no server-only imports. Reuses the shared
 * outline derivations from src/features/player/outline-core.ts and the
 * shared expiry predicate from ./enrollment-expiry.ts; this module only
 * composes them into one view-model per enrolled course.
 */
import {
  deriveContinueAction,
  deriveOutlineSummary,
  flattenLessons,
  formatTotalDuration,
  sumKnownDurations,
} from "@/features/player/outline-core";
import { type EnrolledCourse } from "./enrolled-course";
import { isEnrollmentExpired } from "./enrollment-expiry";

/** The dashboard card's "next up" lesson: where it links and what it says. */
export interface NextUpLesson {
  lessonId: string;
  lessonTitle: string;
  chapterTitle: string; // title of the chapter that contains lessonId
  label: "Start" | "Continue";
}

export interface DashboardCourseView {
  slug: string;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  isExpired: boolean;
  chapterCount: number;
  lessonCount: number;
  completedCount: number;
  percentComplete: number; // 0..100 integer; 0 when lessonCount === 0
  totalDurationLabel: string | null;
  nextUp: NextUpLesson | null;
}

/**
 * Derives the dashboard card view-model for a single enrolled course.
 *
 * - An expired enrollment has no live "continue" target (it routes to a
 *   renew flow, not /watch), so `nextUp` is forced to `null` even though the
 *   progress counts/percent/duration stay populated.
 * - Otherwise `nextUp` mirrors `deriveContinueAction`'s target lesson,
 *   enriched with that lesson's own title and its containing chapter's
 *   title (looked up by scanning the outline, not assumed to be chapter 0).
 */
export function deriveDashboardCourseView(
  course: EnrolledCourse,
  now?: Date,
): DashboardCourseView {
  const { outline } = course;
  const lessons = flattenLessons(outline);
  const { completedCount } = deriveOutlineSummary(outline);
  const isExpired = isEnrollmentExpired(course.expiresAt, now);

  const lessonCount = lessons.length;
  const percentComplete =
    lessonCount === 0 ? 0 : Math.round((completedCount / lessonCount) * 100);

  const totalDurationLabel = formatTotalDuration(sumKnownDurations(lessons));

  return {
    slug: outline.slug,
    title: outline.title,
    description: outline.description,
    thumbnailUrl: course.thumbnailUrl,
    isExpired,
    chapterCount: outline.chapters.length,
    lessonCount,
    completedCount,
    percentComplete,
    totalDurationLabel,
    nextUp: isExpired ? null : deriveNextUp(outline),
  };
}

/**
 * Resolves `deriveContinueAction`'s target lesson id into a full `NextUpLesson`
 * by locating the lesson and its containing chapter. Returns `null` when
 * there's nothing to continue (zero-lesson course) or, defensively, when the
 * target id can't be found in the outline.
 */
function deriveNextUp(
  outline: EnrolledCourse["outline"],
): NextUpLesson | null {
  const action = deriveContinueAction(outline);
  if (action.lessonId === null) {
    return null;
  }

  for (const chapter of outline.chapters) {
    const lesson = chapter.lessons.find((candidate) => candidate.id === action.lessonId);
    if (lesson) {
      return {
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        chapterTitle: chapter.title,
        label: action.label,
      };
    }
  }

  return null;
}
