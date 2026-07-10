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
import { Check, ChevronDown } from "lucide-react";

import type { CourseOutline as CourseOutlineData, OutlineLesson } from "@/features/player/outline-core";
import { formatLessonDuration, formatTotalDuration, sumKnownDurations } from "@/features/player/outline-core";
import { cn } from "@/shared/utils/cn";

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

function actionLabel(lesson: OutlineLesson): "Rewatch" | "Resume" | "Start" {
  if (lesson.progress.completed) return "Rewatch";
  if (lesson.progress.positionSeconds > 0 && !lesson.progress.completed) return "Resume";
  return "Start";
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
  // T6 — a title-only lesson (no bunnyVideoId yet) has nothing to play, so
  // suppress the Start/Resume/Rewatch CTA in favor of a muted "not ready" hint.
  const notReady = !lesson.hasVideo;

  const href = `/watch/${lesson.id}`;
  const className = cn(
    "flex items-center justify-between gap-4 border-l-2 border-transparent p-4 transition-colors hover:bg-muted",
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
            Preview
          </span>
        )}
        {notReady && (
          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
            Coming soon
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {duration && <span className="text-xs text-muted-foreground">{duration}</span>}
        {notReady ? (
          <span className="text-xs text-muted-foreground">Not recorded yet</span>
        ) : isCurrent ? (
          <span className="flex items-center gap-1 text-xs font-medium text-primary">Now playing</span>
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
  const initialOpenChapterId =
    (mode === "watch" && findChapterIdForLesson(outline, currentLessonId)) ||
    outline.chapters[0]?.id ||
    null;

  const [openChapterId, setOpenChapterId] = useState<string | null>(initialOpenChapterId);

  // T6 — follow-current: re-seed the open chapter when `currentLessonId`
  // changes to a lesson living in a different chapter. This is the React
  // "adjust state during render in response to a prop change" pattern (see
  // https://react.dev/reference/react/useState#storing-information-from-previous-renders) —
  // deliberately not an effect, so the new chapter is open on the very same
  // render that shows the new current lesson (no flash of the old chapter).
  const [prevCurrentLessonId, setPrevCurrentLessonId] = useState<string | null>(currentLessonId);
  if (mode === "watch" && currentLessonId !== prevCurrentLessonId) {
    setPrevCurrentLessonId(currentLessonId);
    const chapterId = findChapterIdForLesson(outline, currentLessonId);
    if (chapterId) {
      setOpenChapterId(chapterId);
    }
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
      {outline.chapters.map((chapter) => {
        const isOpen = chapter.id === openChapterId;
        const completedCount = chapter.lessons.filter((l) => l.progress.completed).length;
        const totalCount = chapter.lessons.length;
        const allDone = totalCount > 0 && completedCount === totalCount;
        const chapterDuration = formatTotalDuration(sumKnownDurations(chapter.lessons));

        return (
          <section
            key={chapter.id}
            data-testid={`chapter-${chapter.id}`}
            data-open={isOpen}
          >
            <button
              type="button"
              data-testid={`chapter-toggle-${chapter.id}`}
              onClick={() => setOpenChapterId(isOpen ? null : chapter.id)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 p-4 text-left"
            >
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
                  {completedCount}/{totalCount} lessons
                </span>
                {chapterDuration && <span>{chapterDuration}</span>}
                <ChevronDown
                  aria-hidden
                  className={cn("size-4 transition-transform", isOpen && "rotate-180")}
                />
              </div>
            </button>
            {isOpen && (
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
            )}
          </section>
        );
      })}
    </div>
  );
}
