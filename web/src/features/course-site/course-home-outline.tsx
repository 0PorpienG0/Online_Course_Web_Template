import { Check } from "lucide-react";

import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/utils/cn";
import { formatLessonDuration } from "@/features/player/outline-core";

import type { OutlineChapterView, OutlineLessonView } from "./course-home-view";

// ─────────────────────────────────────────────────────────────────────────
// CourseProgressOutline — the LOCKED course-home lesson outline (redesign
// Phase 5). Picked from the kit/course board: visual language v3, "แบบการ์ด
// ต่อบท" (card-per-chapter).
//
// The shipped, still-used `course-outline.tsx` (the watch-page sidebar rail,
// mode="watch") throws away most of what `course-home-view` derives: no
// per-lesson watched meter, no chapter-level progress rail, no unmistakable
// resume target, English-only copy. This component restores all of it for the
// course-home page — each chapter a bordered card, a linear chapter rail up
// top, and a small per-lesson radial ring (a distinct meter shape, not a
// smaller copy of a bar) — while `course-outline.tsx` stays untouched for the
// player.
//
// Presentational only (no props beyond `chapters`, no navigation): access is
// decided server-side on /watch/[lessonId], so this needs no "use client".
// ─────────────────────────────────────────────────────────────────────────

/** Thai action copy, derived from the lesson's own progress — never the
 * literal English word "Resume" (DESIGN.md / Q5 requirement). */
function lessonActionLabel(lesson: OutlineLessonView): string {
  if (!lesson.hasVideo) return "เร็ว ๆ นี้";
  if (lesson.progress.completed) return "เรียนจบแล้ว";
  if (lesson.progress.positionSeconds > 0) return "ดูต่อ";
  return "เริ่มเรียน";
}

function chapterCountLabel(chapter: OutlineChapterView): string {
  return `${chapter.completedCount}/${chapter.totalCount} บทเรียน`;
}

function chapterPercentLabel(chapter: OutlineChapterView): string {
  return `${chapter.percentComplete}%`;
}

/** 0..100 integer, or null when there's no honest fraction to draw. Never a
 * 0% meter — a null watchedFraction means "render nothing", not "render 0". */
function lessonMeterValue(lesson: OutlineLessonView): number | null {
  return lesson.watchedFraction === null ? null : Math.round(lesson.watchedFraction * 100);
}

function progressBarProps(value: number, label?: string) {
  return {
    role: "progressbar" as const,
    "aria-valuenow": value,
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    ...(label ? { "aria-label": label } : {}),
  };
}

function LessonRing({ value }: { value: number }) {
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - value / 100);

  return (
    <svg
      {...progressBarProps(value)}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      className="-rotate-90 shrink-0"
    >
      <circle cx="12" cy="12" r={radius} className="stroke-muted" strokeWidth="3" fill="none" />
      <circle
        cx="12"
        cy="12"
        r={radius}
        className="stroke-primary"
        strokeWidth="3"
        fill="none"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
      />
    </svg>
  );
}

function CardLessonRow({ lesson }: { lesson: OutlineLessonView }) {
  const meterValue = lessonMeterValue(lesson);
  const comingSoon = !lesson.hasVideo;
  const completed = lesson.progress.completed;
  const duration = formatLessonDuration(lesson.durationSeconds);

  return (
    <li
      data-testid={`outline-lesson-${lesson.id}`}
      className={cn(
        "flex items-center gap-3 py-3",
        lesson.isResumeTarget && "-mx-4 rounded-lg bg-accent px-4",
      )}
    >
      {meterValue !== null ? (
        <LessonRing value={meterValue} />
      ) : completed ? (
        <span
          aria-hidden
          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
        >
          <Check className="size-3.5" />
        </span>
      ) : (
        <span
          aria-hidden
          className={cn(
            "size-6 shrink-0 rounded-full border",
            comingSoon ? "border-dashed border-border" : "border-border",
          )}
        />
      )}

      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-sm",
            comingSoon && "text-muted-foreground",
            lesson.isResumeTarget && "font-medium",
          )}
        >
          {lesson.title}
        </p>
        {duration && <p className="text-xs tabular-nums text-muted-foreground">{duration}</p>}
      </div>

      <div className="shrink-0">
        {comingSoon ? (
          <Badge>เร็ว ๆ นี้</Badge>
        ) : lesson.isResumeTarget ? (
          <span data-testid="outline-resume-target">
            <Badge intent="accent">{lessonActionLabel(lesson)}</Badge>
          </span>
        ) : completed ? (
          <span className="text-xs text-muted-foreground">เรียนจบแล้ว</span>
        ) : null}
      </div>
    </li>
  );
}

function CardChapter({ chapter }: { chapter: OutlineChapterView }) {
  return (
    <section
      data-testid={`outline-chapter-${chapter.id}`}
      className="space-y-3 rounded-lg border border-border bg-card p-4"
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="min-w-0 font-heading text-sm font-semibold">{chapter.title}</h3>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {chapterPercentLabel(chapter)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div
              data-testid={`outline-chapter-rail-${chapter.id}`}
              {...progressBarProps(chapter.percentComplete, chapterCountLabel(chapter))}
              className="h-full rounded-full bg-primary"
              style={{ width: `${chapter.percentComplete}%` }}
            />
          </div>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {chapterCountLabel(chapter)}
          </span>
        </div>
      </div>

      <ul className="divide-y divide-border">
        {chapter.lessons.map((lesson) => (
          <CardLessonRow key={lesson.id} lesson={lesson} />
        ))}
      </ul>
    </section>
  );
}

export interface CourseProgressOutlineProps {
  chapters: OutlineChapterView[];
}

export function CourseProgressOutline({ chapters }: CourseProgressOutlineProps) {
  return (
    <div className="space-y-4">
      {chapters.map((chapter) => (
        <CardChapter key={chapter.id} chapter={chapter} />
      ))}
    </div>
  );
}
