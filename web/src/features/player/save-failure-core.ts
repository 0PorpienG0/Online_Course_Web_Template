// F21 — sustained save-failure chip, pure core.
//
// A silent save-position write can fail forever with zero user feedback.
// This module tracks CONSECUTIVE genuine write-errors (savePosition's
// kind:"error") during ACTIVE PLAYBACK — the throttled in-play save armed
// off `timeupdate` — and decides when a quiet chip should surface.
//
// Deliberately excludes:
//   - kind:"skipped" outcomes (authorized-but-refused writes, e.g. capped/
//     expired — expected no-ops, not failures; must not build toward the
//     threshold, but also must not reset an in-progress error streak).
//   - Any save outside active playback (pagehide/visibilitychange/unmount
//     lifecycle flush, end-of-video completion write) — those have no UI
//     surface to report through and are tracked separately (or not at all)
//     by the caller in player-core.tsx.
//
// No React, no I/O — every branch is unit-tested in save-failure-core.test.ts.

/** Consecutive tracked write-errors required before the chip appears. */
export const SAVE_FAILURE_CHIP_THRESHOLD = 3;

/** The three outcomes a tracked (in-play) savePosition call can settle to. */
export type SaveOutcome = "ok" | "skipped" | "error";

/**
 * Fold one tracked save outcome into the running consecutive-error count.
 *
 *   "ok"      -> 0            (a success fully resets the streak)
 *   "skipped" -> prev         (an authorized no-op; streak is neither built
 *                               nor broken)
 *   "error"   -> prev + 1     (accumulates, uncapped)
 */
export function nextFailureCount(prev: number, outcome: SaveOutcome): number {
  switch (outcome) {
    case "ok":
      return 0;
    case "skipped":
      return prev;
    case "error":
      return prev + 1;
  }
}

/** Whether the sustained-failure chip should be visible at this count. */
export function chipVisible(count: number): boolean {
  return count >= SAVE_FAILURE_CHIP_THRESHOLD;
}
