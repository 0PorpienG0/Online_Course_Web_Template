"use client";

// T6 Part A — shared CourseOutline component (chapter -> lesson accordion).
//
// Used by the gated course-home page (mode="detail", PR1) and the watch-page
// sidebar rail (mode="watch", PR2). In watch mode the current lesson's row is
// highlighted as "Now playing" and its chapter is opened by default. No locks:
// every lesson row is a plain Link to /watch/{lessonId}; access is decided
// server-side by the gate on that route, not by this component.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";

import type { CourseOutline as CourseOutlineData, OutlineLesson } from "@/features/player/outline-core";
import {
  deriveWatchedFraction,
  formatLessonDuration,
  formatTotalDuration,
  sumKnownDurations,
} from "@/features/player/outline-core";
import { LessonRing } from "@/shared/ui/lesson-ring";
import { SectionCollapse } from "@/shared/ui/section-collapse";
import { cn } from "@/shared/utils/cn";
import { WATCH_COPY } from "@/features/player/watch-copy";

export interface CourseOutlineProps {
  outline: CourseOutlineData;
  /** "detail" (course-home) or "watch" (sidebar rail). In "watch" mode the
   * chapter holding `currentLessonId` is opened by default. */
  mode?: "detail" | "watch";
  /** Highlight the current lesson (PR2/watch). Optional. */
  currentLessonId?: string | null;
  /** T6 — when provided (watch mode), a plain left-click on a lesson row
   * switches in-place instead of navigating. Modifier-clicks (meta/ctrl/
   * shift/alt) and middle-click still fall through to the real `href` so a
   * new tab opens as usual. Inert/absent in detail mode. */
  onSelectLesson?: (lessonId: string) => void;
}

function findChapterIdForLesson(
  outline: CourseOutlineData,
  lessonId: string | null | undefined,
): string | null {
  if (!lessonId) return null;
  const chapter = outline.chapters.find((c) =>
    c.lessons.some((lesson) => lesson.id === lessonId),
  );
  return chapter?.id ?? null;
}

function actionLabel(lesson: OutlineLesson): string {
  if (lesson.progress.completed) return WATCH_COPY.outline.actionLabels.rewatch;
  if (lesson.progress.positionSeconds > 0 && !lesson.progress.completed) {
    return WATCH_COPY.outline.actionLabels.resume;
  }
  return WATCH_COPY.outline.actionLabels.start;
}

function LessonRow({
  lesson,
  index,
  isCurrent,
  onSelectLesson,
  currentRowRef,
}: {
  lesson: OutlineLesson;
  index: number;
  isCurrent: boolean;
  onSelectLesson?: (lessonId: string) => void;
  currentRowRef?: React.RefObject<HTMLAnchorElement | null>;
}) {
  const duration = formatLessonDuration(lesson.durationSeconds);
  const label = actionLabel(lesson);
  const completed = lesson.progress.completed;
  const inProgress = !completed && lesson.progress.positionSeconds > 0;
  // Decision 4 (Phase 5 redesign round 2) — per-lesson watched-progress ring.
  // `deriveWatchedFraction` returns null for a completed lesson (the
  // checkmark badge above already carries that) or a never-started one
  // (nothing to draw); only a genuinely in-progress lesson with a known
  // duration gets a ring, same "null means render nothing" rule
  // `course-home-outline.tsx` already uses for its own copy of this ring.
  const watchedFraction = deriveWatchedFraction(lesson);
  const ringValue = watchedFraction === null ? null : Math.round(watchedFraction * 100);
  // T6 — a title-only lesson (no bunnyVideoId yet) has nothing to play, so
  // suppress the Start/Resume/Rewatch CTA in favor of a muted "not ready" hint.
  const notReady = !lesson.hasVideo;

  const href = `/watch/${lesson.id}`;
  // Sidebar redesign (Phase 5) — LOCKED to the "v2" treatment: denser rows
  // (p-3), since the "Now Playing" header (OutlineProgressHeader) carries the
  // emphasis now, so the list itself can recede.
  const className = cn(
    "flex items-center justify-between gap-4 border-l-2 border-transparent p-3 transition-colors hover:bg-muted",
    isCurrent && "border-primary bg-primary/10",
  );
  const ariaCurrent = isCurrent ? ("page" as const) : undefined;
  const rowRef = isCurrent ? currentRowRef : undefined;

  const content = (
    <>
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className={cn(
            "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium",
            completed
              ? "bg-primary text-primary-foreground"
              : inProgress
                ? "bg-primary/20 text-primary"
                : "bg-muted text-muted-foreground",
          )}
        >
          {completed ? <Check className="size-3.5" /> : index + 1}
        </span>
        <span
          title={lesson.title}
          className={cn("min-w-0 truncate text-sm", isCurrent && "font-medium text-primary")}
        >
          {lesson.title}
        </span>
        {lesson.isPreview && (
          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
            {WATCH_COPY.outline.badges.preview}
          </span>
        )}
        {notReady && (
          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
            {WATCH_COPY.outline.badges.comingSoon}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {ringValue !== null && <LessonRing value={ringValue} />}
        {duration && <span className="text-xs text-muted-foreground">{duration}</span>}
        {notReady ? (
          <span className="text-xs text-muted-foreground">
            {WATCH_COPY.outline.notRecordedYet}
          </span>
        ) : isCurrent ? (
          <span className="flex items-center gap-1 text-xs font-medium text-primary">
            {WATCH_COPY.rail.nowPlaying}
          </span>
        ) : (
          <span className="flex items-center gap-1 text-xs font-medium text-primary">
            {completed && <Check className="size-3.5" />}
            {label}
          </span>
        )}
      </div>
    </>
  );

  if (onSelectLesson) {
    // T6 — watch mode: keep the real href (so modifier-click / middle-click
    // still open a fresh tab) but intercept a plain left-click to switch the
    // lesson in-place instead of doing a full navigation.
    return (
      <a
        ref={rowRef}
        href={href}
        aria-current={ariaCurrent}
        className={className}
        onClick={(e) => {
          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            onSelectLesson(lesson.id);
          }
        }}
      >
        {content}
      </a>
    );
  }

  return (
    <Link ref={rowRef} href={href} aria-current={ariaCurrent} className={className}>
      {content}
    </Link>
  );
}

export function CourseOutline({
  outline,
  mode = "detail",
  currentLessonId = null,
  onSelectLesson,
}: CourseOutlineProps): React.JSX.Element {
  const currentChapterId = mode === "watch" ? findChapterIdForLesson(outline, currentLessonId) : null;

  // Decision 8 (Phase 5 redesign round 2) — every chapter is now its own
  // independent `SectionCollapse` (uncontrolled: it owns its own open/closed
  // boolean internally). Opening/closing one must never touch another, so
  // this component holds NO shared "which chapter is open" state anymore.
  //
  // The one thing that still needs external help is "follow current lesson"
  // in watch mode: `WatchShell` never remounts `CourseOutline` when the
  // learner switches lessons (that's the whole point of its in-place-switch
  // design — see watch-shell.tsx), so a chapter that starts closed and later
  // becomes the CURRENT one would otherwise never auto-open (an uncontrolled
  // child only reads its `defaultOpen` once, at mount). `SectionCollapse`
  // exposes no controlled-open prop or imperative handle, so the only way to
  // force it open from here is to remount that ONE instance via `key`.
  //
  // `chapterOpenGen` is a per-chapter-id "generation" counter, bumped ONLY
  // for the chapter the current lesson just moved INTO (never for the one it
  // left, and never on every render). A chapter's key therefore only changes
  // — and only remounts — at the exact moment it becomes the current
  // chapter; every other chapter's key (and internal open/closed state,
  // including whatever the learner manually toggled) is left completely
  // alone. This is what keeps decision 8's "no forced-closing of others"
  // promise true even across a chapter-to-chapter lesson switch.
  const [chapterOpenGen, setChapterOpenGen] = useState<Record<string, number>>({});
  // Tracks the previous `currentChapterId` in STATE, not a ref, so the
  // comparison below stays the React-endorsed "adjusting state during
  // render" pattern (react-hooks/refs forbids reading/writing ref.current
  // during render, even for this shape). Update timing and render-order
  // guarantees are unchanged: this still resolves synchronously, in the same
  // render/commit, exactly like the ref it replaces.
  const [prevCurrentChapterId, setPrevCurrentChapterId] = useState<string | null>(currentChapterId);
  if (currentChapterId !== prevCurrentChapterId) {
    if (mode === "watch" && currentChapterId) {
      const chapterId = currentChapterId;
      setChapterOpenGen((prev) => ({ ...prev, [chapterId]: (prev[chapterId] ?? 0) + 1 }));
    }
    setPrevCurrentChapterId(currentChapterId);
  }

  // T6 — follow-current: scroll the current lesson row into view whenever it
  // changes (e.g. via in-place selection or next-lesson auto-advance).
  const currentRowRef = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => {
    if (mode === "watch" && currentRowRef.current) {
      currentRowRef.current.scrollIntoView({ block: "nearest" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLessonId]);

  return (
    <div className="divide-y divide-border rounded-xl border border-border">
      {outline.chapters.map((chapter, chapterIndex) => {
        const completedCount = chapter.lessons.filter((l) => l.progress.completed).length;
        const totalCount = chapter.lessons.length;
        const allDone = totalCount > 0 && completedCount === totalCount;
        const chapterDuration = formatTotalDuration(sumKnownDurations(chapter.lessons));

        // Default open state: in watch mode, only the chapter holding the
        // current lesson (falling back to the first chapter when there is no
        // current lesson, or it isn't found); in detail mode, just the first
        // chapter. Every other chapter defaults closed.
        const defaultOpen =
          mode === "watch"
            ? currentChapterId
              ? chapter.id === currentChapterId
              : chapterIndex === 0
            : chapterIndex === 0;

        return (
          <section key={chapter.id} data-testid={`chapter-${chapter.id}`}>
            <SectionCollapse
              key={`${chapter.id}:${chapterOpenGen[chapter.id] ?? 0}`}
              triggerLabel={`${WATCH_COPY.outline.toggleChapterPrefix} "${chapter.title}"`}
              defaultOpen={defaultOpen}
              header={
                <div className="flex min-w-0 flex-1 items-center justify-between gap-4 py-3 pr-3">
                  <div className="flex min-w-0 items-center gap-2">
                    {allDone && (
                      <span
                        data-testid={`chapter-done-${chapter.id}`}
                        aria-hidden
                        className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
                      >
                        <Check className="size-3" />
                      </span>
                    )}
                    <span title={chapter.title} className="truncate text-sm font-semibold">
                      {chapter.title}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                    <span>
                      {completedCount}/{totalCount} {WATCH_COPY.rail.lessonsUnit}
                    </span>
                    {chapterDuration && <span>{chapterDuration}</span>}
                  </div>
                </div>
              }
            >
              <div className="divide-y divide-border border-t border-border">
                {chapter.lessons.map((lesson, index) => (
                  <LessonRow
                    key={lesson.id}
                    lesson={lesson}
                    index={index}
                    isCurrent={mode === "watch" && lesson.id === currentLessonId}
                    onSelectLesson={onSelectLesson}
                    currentRowRef={currentRowRef}
                  />
                ))}
              </div>
            </SectionCollapse>
          </section>
        );
      })}
    </div>
  );
}
