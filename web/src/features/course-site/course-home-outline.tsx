import { Check, ChevronDown } from "lucide-react";
import Link from "next/link";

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
// Interaction pass (still no props beyond `chapters`): every hasVideo lesson
// row is a full-row `next/link` to /watch/{lessonId} — including completed
// lessons, since rewatch is legal — while a coming-soon (hasVideo: false) row
// stays inert. Access is still decided server-side on /watch/[lessonId], so
// this stays a server component: no "use client", no state. Each chapter is a
// native <details>/<summary> — the header block (title, rail, %, count) is
// the <summary> so it stays visible collapsed; only the lesson list hides.
// Only the chapter holding the resume target opens by default; there is no
// "expand all" control and no persistence.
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

  const rowContent = (
    <>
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
    </>
  );

  // A coming-soon (hasVideo: false) lesson has nothing to play — it stays a
  // plain, inert row: no link, no button (locked decision #1).
  if (comingSoon) {
    return (
      <li data-testid={`outline-lesson-${lesson.id}`} className="flex items-center gap-3 py-3">
        {rowContent}
      </li>
    );
  }

  // Every hasVideo lesson — including a COMPLETED one, since rewatch is
  // legal — is a full-row real `next/link` Link so modifier/middle-click
  // still work. Hover is a quiet surface wash (`hover:bg-muted`, the shadcn
  // "surface" token, NOT this doc's "muted" text meaning); the resume row is
  // already `bg-accent`, so its hover mixes in a touch of `--foreground` to
  // read one step deeper rather than going flat — the same color-mix technique
  // `shared/ui/button.tsx`'s `secondary` variant already uses for its hover.
  return (
    <li data-testid={`outline-lesson-${lesson.id}`}>
      <Link
        href={`/watch/${lesson.id}`}
        className={cn(
          "-mx-4 flex items-center gap-3 rounded-lg px-4 py-3 transition-colors",
          lesson.isResumeTarget
            ? "bg-accent hover:bg-[color-mix(in_oklch,var(--accent),var(--foreground)_6%)]"
            : "hover:bg-muted",
        )}
      >
        {rowContent}
      </Link>
    </li>
  );
}

function CardChapter({ chapter }: { chapter: OutlineChapterView }) {
  // Only the chapter holding the resume target opens by default (locked
  // decision #2). No state, no persistence: this is evaluated once per
  // render from the view-model, same as everything else here.
  const isResumeChapter = chapter.lessons.some((lesson) => lesson.isResumeTarget);

  return (
    <details
      data-testid={`outline-chapter-${chapter.id}`}
      open={isResumeChapter}
      className="group overflow-hidden rounded-lg border border-border bg-card"
    >
      {/* The chapter header IS the <summary> — title, rail, %, and lesson
          count stay visible even when collapsed; only the <ul> below hides.
          `list-none` + the webkit pseudo-element strip the browser's default
          disclosure triangle in favor of the explicit ChevronDown below. */}
      <summary
        className={cn(
          "flex cursor-pointer list-none items-start justify-between gap-3 p-4 transition-colors hover:bg-muted",
          "[&::-webkit-details-marker]:hidden",
        )}
      >
        <div className="min-w-0 flex-1 space-y-2">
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

        {/* Hairline-muted, monochrome, aria-hidden (Iconography rule): the
            adjacent header text carries the meaning, this is structure only.
            Rotates via the stock Tailwind `group-open:` variant, which reads
            <details>'s own `open` attribute — no client JS needed. */}
        <ChevronDown
          aria-hidden
          data-testid={`outline-chapter-chevron-${chapter.id}`}
          className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>

      <ul className="divide-y divide-border px-4 pb-4">
        {chapter.lessons.map((lesson) => (
          <CardLessonRow key={lesson.id} lesson={lesson} />
        ))}
      </ul>
    </details>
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
