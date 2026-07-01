// Lane D — savePosition core: pure, fully unit-testable logic.
//
// No Prisma, no cookies, no server-only imports. Designed for injection of the
// pre-resolved sessionGuard and authorizeLesson results so every branch can be
// exercised offline in the test suite.
//
// Two exports:
//   clampPosition    — sanitises a client-supplied seconds value to [0, duration].
//   resolveSavePosition — combines the guard + authorize decisions with the clamped
//                         seconds into a typed write/skip verdict.

import type { SessionGuardResult } from "@/features/auth/session-guard.server";
import type { AuthorizeResult } from "@/features/video-protect/authorize-lesson";

// ---------------------------------------------------------------------------
// clampPosition
// ---------------------------------------------------------------------------

/**
 * Sanitise a client-supplied playback position.
 *
 * Rules (tested in save-position-core.test.ts):
 *   - NaN, -Infinity, or any negative value → 0.
 *   - Fractional seconds are floored to an integer.
 *   - If `duration` is a finite positive number, the result is clamped to
 *     `[0, duration]`.
 *   - If `duration` is null, undefined, or non-finite (Infinity/-Infinity/NaN),
 *     there is no upper bound — only the `>= 0` floor applies.
 *   - Special case: +Infinity seconds with null/non-finite duration → 0
 *     (both ends are unbounded; fall back to safe zero).
 *
 * @param seconds   Raw seconds value from the client.
 * @param duration  Known video duration in seconds, or null when unknown.
 * @returns         Sanitised integer in [0, duration].
 */
export function clampPosition(
  seconds: number,
  duration: number | null,
): number {
  // Determine whether we have a usable upper bound first, because the handling
  // of +Infinity seconds depends on it.
  const hasUpperBound =
    duration !== null && duration !== undefined && isFinite(duration);

  // NaN or negative → always 0.
  if (isNaN(seconds) || seconds < 0) {
    return 0;
  }

  // +Infinity seconds with a finite duration: every position beyond the end
  // is just the end. +Infinity seconds with no finite duration: there is no
  // meaningful value to store, so fall back to 0.
  if (!isFinite(seconds)) {
    return hasUpperBound ? (duration as number) : 0;
  }

  // Finite, non-negative seconds: floor to integer then clamp to upper bound.
  const floored = Math.floor(seconds);
  return hasUpperBound ? Math.min(floored, duration as number) : floored;
}

// ---------------------------------------------------------------------------
// resolveSavePosition
// ---------------------------------------------------------------------------

/**
 * Input to resolveSavePosition. Pass in the already-resolved guard and
 * authorize results together with the (untrusted) client-supplied seconds and
 * the server-known video duration.
 */
export interface ResolveSavePositionInput {
  /** Result from sessionGuard(). */
  guard: SessionGuardResult;
  /** Result from authorizeLesson(). */
  authorize: AuthorizeResult;
  /** Client-supplied playback position (seconds). Never trusted raw — always clamped. */
  seconds: number;
  /** Server-known video duration in seconds, or null when unknown. */
  duration: number | null;
  /** Stamped true on the player 'ended' event (D3). Defaults to false. */
  completed?: boolean;
}

/** The action should write the clamped position to the resolved enrollment. */
export interface WriteVerdict {
  write: true;
  /** Server-resolved enrollment ID. Never client-supplied (IDOR-safe). */
  enrollmentId: string;
  /** Position sanitised by clampPosition — safe to persist. */
  seconds: number;
  /** True when this save represents lesson completion (D3). */
  completed: boolean;
}

/** The action should skip the write; never throw to the client. */
export interface SkipVerdict {
  write: false;
  reason: "unauthorized" | "not_found" | "none" | "expired" | "capped";
}

export type ResolveSavePositionResult = WriteVerdict | SkipVerdict;

/**
 * Pure decision function: combine the guard + authorize verdicts with the
 * requested position to produce either a write instruction or a typed skip.
 *
 * The caller (save-position.ts) is responsible for the I/O side-effects; this
 * function is entirely free of them so every branch can be unit-tested with
 * injected values.
 *
 * Gate order (mirrors heartbeat):
 *   1. sessionGuard — unauthorized if no valid session.
 *   2. authorizeLesson — propagates not_found / none / expired / capped.
 *   3. On success: return the clamped position + server-resolved enrollmentId.
 */
export function resolveSavePosition(
  input: ResolveSavePositionInput,
): ResolveSavePositionResult {
  const { guard, authorize, seconds, duration, completed } = input;

  // 1. Session gate.
  if (!guard.ok) {
    return { write: false, reason: "unauthorized" };
  }

  // 2. Lesson / enrollment gate.
  if (!authorize.ok) {
    return { write: false, reason: authorize.reason };
  }

  // 3. Happy path — clamp and return write instruction.
  const clamped = clampPosition(seconds, duration);

  return {
    write: true,
    enrollmentId: authorize.enrollment.id,
    seconds: clamped,
    completed: completed ?? false,
  };
}
