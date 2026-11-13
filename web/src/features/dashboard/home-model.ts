/**
 * Pure view model for the N00 home dashboard.
 *
 * Built only from data the dashboard already loads (`getMyCourses`): each
 * enrolled course's outline with per-lesson progress (resume position,
 * completed flag, last-touched time). No I/O, no React. Things the platform
 * does not record — minutes per day, streaks, goals — are deliberately not
 * invented here; every number below is derivable from real progress rows.
 */
import {
  type CourseOutline,
  type OutlineLesson,
  deriveContinueAction,
  deriveOutlineSummary,
  flattenLessons,
} from "@/features/player/outline-core";
import {
  type EnrolledCourse,
  pickMostRecentCourse,
  sortCoursesByActivity,
} from "./enrolled-course";
import { isEnrollmentExpired } from "./enrollment-expiry";

/** The platform's audience is in Thailand; dates/greetings use its clock. */
export const HOME_TIME_ZONE = "Asia/Bangkok";

export type CourseActionLabel = "Start" | "Continue" | "Review";

export interface HomeCourseCard {
  slug: string;
  title: string;
  thumbnailUrl: string | null;
  completedCount: number;
  total: number;
  /** 0–100, rounded. 0 when the course has no lessons. */
  pct: number;
  expired: boolean;
  finished: boolean;
  /** When access ended, e.g. "15 Oct 2026" — set only for an expired card. */
  endedOn: string | null;
  /** One line under the title: what's next, or why there is nothing next. */
  note: string;
  /** Where the card's button goes; null = no button (expired / no lessons). */
  action: { lessonId: string; label: CourseActionLabel } | null;
}

export interface HomeContinue {
  course: { slug: string; title: string; thumbnailUrl: string | null };
  lesson: {
    id: string;
    title: string;
    chapterNumber: number;
    /** 1-based position of the lesson across the whole course. */
    lessonNumber: number;
    positionSeconds: number;
    durationSeconds: number | null;
  };
  label: "Start" | "Continue";
  completedCount: number;
  total: number;
  pct: number;
  /** Whole minutes left in this lesson; null when its length is unknown. */
  minutesLeft: number | null;
  /** Up to three not-yet-completed lessons after this one, in course order. */
  upNext: { id: string; title: string; lessonNumber: number; durationSeconds: number | null }[];
}

export interface HomeHistoryItem {
  lessonId: string;
  title: string;
  lessonNumber: number;
  courseSlug: string;
  courseTitle: string;
  thumbnailUrl: string | null;
  positionSeconds: number;
  durationSeconds: number | null;
  completed: boolean;
  watchedAt: Date;
}

export interface HomeStats {
  /** Seconds of video watched, from resume positions and completed lessons. */
  watchedSeconds: number;
  lessonsCompleted: number;
  totalLessons: number;
  coursesInProgress: number;
  coursesCompleted: number;
  /** Up to three courses with the most watched time, most first. */
  byCourse: { slug: string; title: string; seconds: number }[];
}

export interface HomeModel {
  continue: HomeContinue | null;
  courses: HomeCourseCard[];
  history: HomeHistoryItem[];
  stats: HomeStats;
}

export const HISTORY_LIMIT = 12;

function pctOf(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

/** Seconds of one lesson the learner has watched. */
export function watchedSecondsOf(lesson: OutlineLesson): number {
  const { positionSeconds, completed } = lesson.progress;
  const duration = lesson.durationSeconds;
  if (completed) return duration ?? positionSeconds;
  return duration === null ? positionSeconds : Math.min(positionSeconds, duration);
}

function lessonIndex(outline: CourseOutline): Map<string, { lesson: OutlineLesson; number: number; chapter: number }> {
  const index = new Map<string, { lesson: OutlineLesson; number: number; chapter: number }>();
  let number = 0;
  outline.chapters.forEach((chapter, chapterIdx) => {
    for (const lesson of chapter.lessons) {
      number += 1;
      index.set(lesson.id, { lesson, number, chapter: chapterIdx + 1 });
    }
  });
  return index;
}

export function buildHomeCourseCard(course: EnrolledCourse, now: Date): HomeCourseCard {
  const { outline } = course;
  const lessons = flattenLessons(outline);
  const { completedCount, total } = deriveOutlineSummary(outline);
  const expired = isEnrollmentExpired(course.expiresAt, now);
  const finished = total > 0 && completedCount === total;

  const base = {
    slug: outline.slug,
    title: outline.title,
    thumbnailUrl: course.thumbnailUrl,
    completedCount,
    total,
    pct: pctOf(completedCount, total),
    expired,
    finished,
    endedOn: expired && course.expiresAt ? formatShortDate(course.expiresAt) : null,
  };

  if (expired) {
    return { ...base, note: "Access has ended", action: null };
  }
  if (total === 0) {
    return { ...base, note: "No lessons yet", action: null };
  }
  if (finished) {
    return {
      ...base,
      note: `All ${total} lessons done`,
      action: { lessonId: lessons[0].id, label: "Review" },
    };
  }

  const next = deriveContinueAction(outline);
  const nextLesson = lessons.find((lesson) => lesson.id === next.lessonId) ?? lessons[0];
  return {
    ...base,
    note: `${next.label === "Start" ? "Start with" : "Next"}: ${nextLesson.title}`,
    action: { lessonId: nextLesson.id, label: next.label },
  };
}

function buildContinue(course: EnrolledCourse): HomeContinue | null {
  const { outline } = course;
  const action = deriveContinueAction(outline);
  if (action.lessonId === null) return null;

  const index = lessonIndex(outline);
  const entry = index.get(action.lessonId);
  if (!entry) return null;

  const { lesson } = entry;
  const { completedCount, total } = deriveOutlineSummary(outline);
  const position = lesson.progress.completed ? 0 : lesson.progress.positionSeconds;
  const minutesLeft =
    lesson.durationSeconds === null
      ? null
      : Math.max(1, Math.ceil((lesson.durationSeconds - Math.min(position, lesson.durationSeconds)) / 60));

  const upNext = flattenLessons(outline)
    .slice(entry.number) // lessons after this one (entry.number is 1-based)
    .filter((next) => !next.progress.completed)
    .slice(0, 3)
    .map((next) => ({
      id: next.id,
      title: next.title,
      lessonNumber: index.get(next.id)!.number,
      durationSeconds: next.durationSeconds,
    }));

  return {
    course: { slug: outline.slug, title: outline.title, thumbnailUrl: course.thumbnailUrl },
    lesson: {
      id: lesson.id,
      title: lesson.title,
      chapterNumber: entry.chapter,
      lessonNumber: entry.number,
      positionSeconds: position,
      durationSeconds: lesson.durationSeconds,
    },
    label: action.label,
    completedCount,
    total,
    pct: pctOf(completedCount, total),
    minutesLeft,
    upNext,
  };
}

export function buildHomeModel(courses: EnrolledCourse[], now: Date = new Date()): HomeModel {
  const ordered = sortCoursesByActivity(courses);
  const active = ordered.filter((course) => !isEnrollmentExpired(course.expiresAt, now));

  // Same hero rule the dashboard always had: the most recently active live
  // course, else the first live one. Expired courses are never the hero.
  const heroCourse = pickMostRecentCourse(active) ?? active[0] ?? null;

  const history: HomeHistoryItem[] = [];
  let watchedSeconds = 0;
  let lessonsCompleted = 0;
  let totalLessons = 0;
  let coursesInProgress = 0;
  let coursesCompleted = 0;
  const byCourse: HomeStats["byCourse"] = [];

  for (const course of ordered) {
    const { outline } = course;
    const index = lessonIndex(outline);
    const lessons = flattenLessons(outline);
    const done = lessons.filter((lesson) => lesson.progress.completed).length;
    const started = lessons.some((lesson) => lesson.progress.updatedAt !== null);

    totalLessons += lessons.length;
    lessonsCompleted += done;
    if (lessons.length > 0 && done === lessons.length) coursesCompleted += 1;
    else if (started) coursesInProgress += 1;

    const expired = isEnrollmentExpired(course.expiresAt, now);
    let courseSeconds = 0;
    for (const lesson of lessons) {
      courseSeconds += watchedSecondsOf(lesson);
      const { updatedAt, positionSeconds, completed } = lesson.progress;
      // History only lists lessons the learner can still open.
      if (expired || updatedAt === null || (positionSeconds <= 0 && !completed)) continue;
      history.push({
        lessonId: lesson.id,
        title: lesson.title,
        lessonNumber: index.get(lesson.id)!.number,
        courseSlug: outline.slug,
        courseTitle: outline.title,
        thumbnailUrl: course.thumbnailUrl,
        positionSeconds,
        durationSeconds: lesson.durationSeconds,
        completed,
        watchedAt: updatedAt,
      });
    }
    watchedSeconds += courseSeconds;
    if (courseSeconds > 0) byCourse.push({ slug: outline.slug, title: outline.title, seconds: courseSeconds });
  }

  byCourse.sort((a, b) => b.seconds - a.seconds);

  history.sort((a, b) => b.watchedAt.getTime() - a.watchedAt.getTime());

  return {
    continue: heroCourse ? buildContinue(heroCourse) : null,
    courses: ordered.map((course) => buildHomeCourseCard(course, now)),
    history: history.slice(0, HISTORY_LIMIT),
    stats: {
      watchedSeconds,
      lessonsCompleted,
      totalLessons,
      coursesInProgress,
      coursesCompleted,
      byCourse: byCourse.slice(0, 3),
    },
  };
}

// ── Formatting (Bangkok clock) ──────────────────────────────────────────────

function bangkokParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: HOME_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    dayKey: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
    time: `${get("hour")}:${get("minute")}`,
  };
}

/** "Good morning" / "Good afternoon" / "Good evening" on the Bangkok clock. */
export function greetingFor(now: Date): string {
  const { hour } = bangkokParts(now);
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

/** "Wednesday 11 November" on the Bangkok clock. */
export function formatHomeDate(now: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: HOME_TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
}

/** "Today, 19:40" · "Yesterday" · "Sun 8 Nov" — when a lesson was last watched. */
export function formatWatchedAt(at: Date, now: Date): string {
  const a = bangkokParts(at);
  const today = bangkokParts(now);
  const yesterday = bangkokParts(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  if (a.dayKey === today.dayKey) return `Today, ${a.time}`;
  if (a.dayKey === yesterday.dayKey) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: HOME_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  })
    .format(at)
    .replace(",", "")
    .replace("Sept", "Sep");
}

/** "15 Oct 2026" on the Bangkok calendar. */
export function formatShortDate(at: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: HOME_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  })
    .format(at)
    .replace("Sept", "Sep");
}

/** "7:42" / "1:02:05" for a position or a length. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = String(s % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

/** Watched time split for the stat tile: big number + unit. */
export function splitWatched(seconds: number): { value: number; unit: "min" | "hr" } {
  const minutes = Math.round(seconds / 60);
  if (minutes < 120) return { value: minutes, unit: "min" };
  return { value: Math.round((minutes / 60) * 10) / 10, unit: "hr" };
}
