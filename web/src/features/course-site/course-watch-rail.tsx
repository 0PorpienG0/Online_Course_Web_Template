"use client";

import { OutlineProgressHeader } from "./outline-progress-header";
import { CourseOutline } from "./course-outline";
import type { CourseOutline as CourseOutlineData } from "@/features/player/outline-core";

// ---------------------------------------------------------------------------
// CourseWatchRail — the watch-page sidebar rail (sidebar redesign, Phase 5).
//
// Composes OutlineProgressHeader + CourseOutline (mode="watch") — the two
// files the redesign's grilled decision treats as ONE composite, not two
// independent components.
//
// LOCKED DECISIONS (this round, superseding the earlier v1/v2/v3 variant
// board): the rail is now ONE fixed behavior at every breakpoint, not a
// desktop hierarchy treatment paired with its own mobile mechanism.
//   - Desktop header: "Now Playing leads" (the former v2) — the current
//     lesson (+ chapter) is promoted above the count/progress-bar as the
//     header's hero line.
//   - Mobile: ALWAYS INLINE below the player, in the page's own document
//     flow. No sheet, no drawer, no tap-to-expand toggle, no outer trigger of
//     any kind — matching how CourseOutline already behaves on
//     /courses/[slug] (a normal stacked block, no floating/overlay
//     behavior). Width simply follows the normal flow once it's no longer
//     floating.
//
// This component therefore no longer switches on anything: it renders
// header+outline exactly once, unconditionally, for every viewport.
// ---------------------------------------------------------------------------

export interface CourseWatchRailProps {
  outline: CourseOutlineData;
  currentLessonId: string | null;
  onSelectLesson: (lessonId: string) => void;
  completedCount: number;
  total: number;
  courseTotal: string | null;
}

/** Finds the current lesson's title and its chapter's title, if known. */
function findCurrentLessonContext(
  outline: CourseOutlineData,
  lessonId: string | null,
): { lessonTitle: string | null; chapterTitle: string | null } {
  if (!lessonId) return { lessonTitle: null, chapterTitle: null };
  for (const chapter of outline.chapters) {
    const lesson = chapter.lessons.find((l) => l.id === lessonId);
    if (lesson) return { lessonTitle: lesson.title, chapterTitle: chapter.title };
  }
  return { lessonTitle: null, chapterTitle: null };
}

export function CourseWatchRail({
  outline,
  currentLessonId,
  onSelectLesson,
  completedCount,
  total,
  courseTotal,
}: CourseWatchRailProps) {
  const { lessonTitle, chapterTitle } = findCurrentLessonContext(outline, currentLessonId);

  return (
    <div data-testid="rail-outline" className="space-y-4">
      <OutlineProgressHeader
        completedCount={completedCount}
        total={total}
        courseTotal={courseTotal}
        currentLessonTitle={lessonTitle}
        currentChapterTitle={chapterTitle}
      />
      <CourseOutline
        outline={outline}
        mode="watch"
        currentLessonId={currentLessonId}
        onSelectLesson={onSelectLesson}
      />
    </div>
  );
}
