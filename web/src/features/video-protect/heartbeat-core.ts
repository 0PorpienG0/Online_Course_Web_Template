// TC1 (CC-1) — Pure heartbeat crediting core. The route handler is a thin
// adapter (sessionGuard → authorizeLesson → applyHeartbeat → mint → respond);
// all clock/cap logic lives here so it tests offline, mirroring the
// validateSession / getActiveEnrollment pattern.
//
// Credit formula (Decision 3 / CC-1):
//   credited = lastBeatAt == null
//              ? 0                                          ← first beat
//              : min(floor((now - lastBeatAt) / 1000), MAX_INTERVAL_SECONDS)
//
// Write order: watchSecondsUsed += credited → lastBeatAt = now → THEN check cap.
// This matches the "credit-before-cap" ordering in the four-outcome contract.
//
// Cap boundary: watchCapSeconds != null && watchSecondsUsed >= watchCapSeconds
// → capped (inclusive >=, matching getActiveEnrollment so mint and heartbeat
// agree on "capped"). watchCapSeconds == null → never capped.
//
// The 401-before-credit ordering is the ROUTE's responsibility (sessionGuard
// before calling applyHeartbeat). This function does NOT do auth.

import { MAX_INTERVAL_SECONDS } from "./constants";

export interface HeartbeatInput {
  watchSecondsUsed: number;
  watchCapSeconds: number | null;
  lastBeatAt: Date | null;
}

export interface HeartbeatResult {
  /** watchSecondsUsed after crediting this beat. */
  watchSecondsUsed: number;
  /** Always equals the `now` passed to applyHeartbeat. */
  lastBeatAt: Date;
  /** true → route must refuse the re-mint and surface "watch time used up". */
  capped: boolean;
}

/**
 * Credit a heartbeat beat and report whether the watch-time cap has been hit.
 *
 * Pure function over the enrollment state slice. No side effects; the route
 * handler writes the returned values back to the database.
 *
 * @param input   Current enrollment watch-state snapshot.
 * @param now     Beat timestamp (caller controls the clock — no Date.now() here).
 */
export function applyHeartbeat(
  input: HeartbeatInput,
  now: Date,
): HeartbeatResult {
  const { watchCapSeconds, lastBeatAt } = input;

  // Credit computation.
  // First beat (lastBeatAt == null): credit 0 and set lastBeatAt so the next
  // beat starts the clock. This matches the spec's "first beat credits 0."
  let credited: number;
  if (lastBeatAt === null) {
    credited = 0;
  } else {
    const deltaSecs = Math.floor(
      (now.getTime() - lastBeatAt.getTime()) / 1000,
    );
    // Clamp to MAX_INTERVAL_SECONDS: a long pause or dropped beats can't
    // over-credit. A spammed beat (delta=0) credits 0.
    credited = Math.min(Math.max(deltaSecs, 0), MAX_INTERVAL_SECONDS);
  }

  // Write watchSecondsUsed and lastBeatAt first, then check cap.
  // A beat that crosses the cap still credits the partial seconds then caps.
  const watchSecondsUsed = input.watchSecondsUsed + credited;
  const nextLastBeatAt = now;

  // Inclusive cap boundary: >= matches getActiveEnrollment's gate so both
  // endpoints agree on "capped". null means uncapped — skip the check.
  const capped =
    watchCapSeconds !== null && watchSecondsUsed >= watchCapSeconds;

  return { watchSecondsUsed, lastBeatAt: nextLastBeatAt, capped };
}
