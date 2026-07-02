// Shared "N / M lessons" + progress bar header. Extracted from the course
// detail page (E1) so both the detail page and the watch-page sidebar rail
// can render identical progress chrome from one place.

export interface OutlineProgressHeaderProps {
  completedCount: number;
  total: number;
  /** Optional course-total duration string (e.g. "45m", "1h 2m"). */
  courseTotal?: string | null;
}

export function OutlineProgressHeader({
  completedCount,
  total,
  courseTotal,
}: OutlineProgressHeaderProps) {
  const progressPct = total > 0 ? Math.round((completedCount / total) * 100) : 0;

  return (
    <>
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {completedCount} / {total} lessons
        </span>
        {courseTotal && <span>{courseTotal}</span>}
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          data-testid="outline-progress-bar"
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </>
  );
}
