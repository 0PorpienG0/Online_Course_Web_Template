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

import { remainingSeconds, watchBudgetMeterColor, type WatchBudgetMeterColor } from "./watch-budget";
import { formatTotalDuration } from "@/features/player/outline-core";
import { cn } from "@/shared/utils/cn";

/**
 * Fill color per drain-meter bucket. Deliberately NOT `bg-primary` (the
 * content-progress bar's fill, see `OutlineProgressHeader`) so the two bars
 * are never visually confused even though they sit next to each other on the
 * course-home page.
 *
 * "red"/budget-reached is an EXPECTED LIMIT, not a failure (DESIGN "Security
 * Tone") — it must not read as error-red. It shares `bg-warning` with the
 * "amber"/low bucket; low vs. reached stay distinguishable by the bar's fill
 * value (70% vs 100%), not by alarm color.
 */
const METER_FILL_CLASS: Record<WatchBudgetMeterColor, string> = {
  green: "bg-success",
  amber: "bg-warning",
  red: "bg-warning",
};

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
  const usedSeconds = Math.min(watchSecondsUsed, watchCapSeconds);
  const usedLabel = formatDurationOrZero(usedSeconds);
  const capLabel = formatDurationOrZero(watchCapSeconds);
  const leftLabel = formatDurationOrZero(left);

  // used-fraction for the drain meter (0..1). A zero-second cap has no room
  // to "use" at all, so treat it as fully drained (100%) rather than dividing
  // by zero.
  const usedFraction = watchCapSeconds === 0 ? 1 : usedSeconds / watchCapSeconds;
  const usedPct = Math.round(usedFraction * 100);
  const meterColor = watchBudgetMeterColor(usedFraction);

  return (
    <div
      data-testid="watch-budget-summary"
      className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
    >
      <p className="font-medium text-foreground">Watch time budget</p>
      <div
        role="progressbar"
        aria-valuenow={usedPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Watch time budget: ${usedLabel} used of ${capLabel}`}
        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          data-testid="watch-budget-meter-fill"
          className={cn("h-full rounded-full transition-[width]", METER_FILL_CLASS[meterColor])}
          style={{ width: `${usedPct}%` }}
        />
      </div>
      <p className="mt-1">
        {usedLabel} used of {capLabel} · {leftLabel} left
      </p>
    </div>
  );
}
