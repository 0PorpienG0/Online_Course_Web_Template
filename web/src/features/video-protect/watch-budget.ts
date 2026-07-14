// TC7 — watch-time budget warning, pure core. Two pure functions govern the
// in-player "quiet chip" that warns a capped student their watch budget is
// running low. Deliberately display-only: the capped terminal overlay (not
// this module) owns the zero-remaining state.

import { WATCH_WARNING_THRESHOLD_SECONDS } from "./constants";

/**
 * Remaining watch budget in seconds. `null` cap means uncapped -> null.
 * Never negative (clamped at 0).
 */
export function remainingSeconds(used: number, cap: number | null): number | null {
  if (cap === null) return null;
  return Math.max(0, cap - used);
}

/**
 * Quiet warning text for the in-player chip, or `null` when the chip must be
 * hidden. Hidden when: uncapped (remaining null), no budget left (<= 0, the
 * capped terminal overlay owns zero), or plenty left (remaining > threshold).
 * Threshold is INCLUSIVE. Under 60s -> "less than a minute"; otherwise
 * ceil-rounded minutes so it never reads "0 min" while still playing.
 */
export function watchWarningText(
  remaining: number | null,
  threshold: number = WATCH_WARNING_THRESHOLD_SECONDS,
): string | null {
  if (remaining === null) return null;
  if (remaining <= 0) return null;
  if (remaining > threshold) return null;
  if (remaining < 60) return "less than a minute of watch time left";
  return `~${Math.ceil(remaining / 60)} min of watch time left`;
}

/** Color bucket for the course-home watch-budget DRAIN meter (Fix 3a). */
export type WatchBudgetMeterColor = "green" | "amber" | "red";

/**
 * Maps a used-fraction (0..1 = used / cap) to a drain-meter color bucket.
 * Documented thresholds (drains green -> amber -> red as budget is consumed):
 *   - usedFraction <  0.7  -> "green"  (plenty of budget left)
 *   - usedFraction <  0.9  -> "amber"  (getting low)
 *   - usedFraction >= 0.9  -> "red"    (nearly or fully exhausted)
 * Boundaries are the lower-bucket's exclusive upper edge, i.e. exactly 0.7
 * is "amber" and exactly 0.9 is "red" (not the bucket below).
 *
 * Input is clamped to [0, 1] first: a beat can over-credit `watchSecondsUsed`
 * slightly past the cap (see `remainingSeconds`), which would otherwise push
 * a raw used/cap ratio above 1.
 */
export function watchBudgetMeterColor(usedFraction: number): WatchBudgetMeterColor {
  const clamped = Math.min(1, Math.max(0, usedFraction));
  if (clamped < 0.7) return "green";
  if (clamped < 0.9) return "amber";
  return "red";
}
