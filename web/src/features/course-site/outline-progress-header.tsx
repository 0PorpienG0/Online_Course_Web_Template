// Shared "N / M lessons" + progress bar header. Extracted from the course
// detail page (E1) so both the detail page and the watch-page sidebar rail
// can render identical progress chrome from one place.
//
// Sidebar redesign (Phase 5) — LOCKED decision 3: "Now Playing leads" wins.
// The board ran three hierarchy treatments (v1 quiet-rail, v2 "Now Playing"
// leads, v3 progress-led); v1 and v3 are deleted, not kept behind a flag.
// When the current lesson is known, its title (and chapter) sit above the
// count/bar as the header's lead line. When it isn't known (no call site
// notion of "current"), the header falls back to the plain count/bar quiet
// strip rather than rendering an empty/placeholder hero.

import { WATCH_COPY } from "@/features/player/watch-copy";

export interface OutlineProgressHeaderProps {
  completedCount: number;
  total: number;
  /** Optional course-total duration string (e.g. "45m", "1h 2m"). */
  courseTotal?: string | null;
  /** Promotes the current lesson above the count/bar as the header's lead
   * line. When absent/null, the header falls back to the plain count/bar. */
  currentLessonTitle?: string | null;
  /** The current lesson's chapter, shown under its title. Ignored unless
   * `currentLessonTitle` is also set. */
  currentChapterTitle?: string | null;
}

export function OutlineProgressHeader({
  completedCount,
  total,
  courseTotal,
  currentLessonTitle = null,
  currentChapterTitle = null,
}: OutlineProgressHeaderProps) {
  const progressPct = total > 0 ? Math.round((completedCount / total) * 100) : 0;

  const bar = (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div
        data-testid="outline-progress-bar"
        className="h-full rounded-full bg-primary transition-[width]"
        style={{ width: `${progressPct}%` }}
      />
    </div>
  );

  const countLine = (
    <div className="flex items-center justify-between text-sm text-muted-foreground">
      <span className="tabular-nums">
        {completedCount} / {total} {WATCH_COPY.rail.lessonsUnit}
      </span>
      {courseTotal && <span className="tabular-nums">{courseTotal}</span>}
    </div>
  );

  if (currentLessonTitle) {
    return (
      <div className="space-y-3">
        <div className="space-y-0.5">
          <p className="text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">
            {WATCH_COPY.rail.nowPlaying}
          </p>
          <p
            title={currentLessonTitle}
            className="truncate text-lg font-semibold text-foreground"
          >
            {currentLessonTitle}
          </p>
          {currentChapterTitle && (
            <p title={currentChapterTitle} className="truncate text-xs text-muted-foreground">
              {currentChapterTitle}
            </p>
          )}
        </div>
        {countLine}
        {bar}
      </div>
    );
  }

  // No current lesson known — the plain quiet strip: count line, then the bar.
  return (
    <div className="space-y-2">
      {countLine}
      {bar}
    </div>
  );
}
