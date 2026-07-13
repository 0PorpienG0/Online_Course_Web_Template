// Batch 3 / F13 (Q2) — student-facing watch-time BUDGET meter on the
// enrolled course-home. Deliberately narrow: used vs. cap, nothing else.
//
// This is NOT content progress and must never be computed as a fraction of
// course length — a capped student's watch budget and the course's total
// runtime are independent numbers (e.g. a 4h course with a 2h cap is not
// "50% done" in any sense this component expresses). The course-length line
// (`OutlineProgressHeader`'s `courseTotal`) is a separate, separately
// labelled block; this component only ever talks about *time watched* vs.
// *time allotted*.
//
// Hidden entirely when uncapped (`watchCapSeconds === null`) — an uncapped
// student has no budget to report.

import { remainingSeconds } from "./watch-budget";
import { formatTotalDuration } from "@/features/player/outline-core";

/**
 * `formatTotalDuration` renders `null` for non-positive durations (it never
 * prints "0m" on its own, so lesson/chapter rows don't show a literal zero).
 * Here a zero IS meaningful — "fully used" is a real, expected state — so we
 * fall back to an explicit "0m" instead of letting `null` leak into the DOM.
 */
function formatDurationOrZero(seconds: number): string {
  return formatTotalDuration(seconds) ?? "0m";
}

export interface WatchBudgetSummaryProps {
  watchSecondsUsed: number;
  watchCapSeconds: number | null;
}

export function WatchBudgetSummary({
  watchSecondsUsed,
  watchCapSeconds,
}: WatchBudgetSummaryProps) {
  if (watchCapSeconds === null) return null;

  const left = remainingSeconds(watchSecondsUsed, watchCapSeconds) ?? 0;

  // A beat credits atomically and can push watchSecondsUsed slightly past the
  // cap on the final over-crediting beat. Clamp the displayed "used" to the
  // cap so the line never reads higher than the allotment (e.g. never
  // "2h 1m used of 2h"); `left` is already clamped at 0 by remainingSeconds.
  const usedLabel = formatDurationOrZero(Math.min(watchSecondsUsed, watchCapSeconds));
  const capLabel = formatDurationOrZero(watchCapSeconds);
  const leftLabel = formatDurationOrZero(left);

  return (
    <div
      data-testid="watch-budget-summary"
      className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
    >
      <p className="font-medium text-foreground">Watch time budget</p>
      <p className="mt-0.5">
        {usedLabel} used of {capLabel} · {leftLabel} left
      </p>
    </div>
  );
}
