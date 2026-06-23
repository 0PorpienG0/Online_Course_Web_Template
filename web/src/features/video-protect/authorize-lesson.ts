// TC2 (CC-2) — Shared IDOR-safe resolve+gate consumed by both the mintToken
// route (C2) and the heartbeat route (C3). Centralises the
//   lessonId → ContentNode (bunnyVideoId, courseId) → getActiveEnrollment
// path so the two routes can't drift apart. Mirrors getActiveEnrollment: pure
// function over injected stores, reason-typed refusals, now is an optional last
// parameter with a default of new Date().
//
// Decision 5 (lane-c-video-protect.md): endpoints take lessonId only — never a
// client enrollmentId (IDOR hole). The server resolves everything server-side.
//
// Refusal taxonomy:
//   "not_found"  → lesson missing, type !== "lesson", or bunnyVideoId is null
//                  (orphan, non-lesson, and no-video are all "nothing to authorize")
//   "none"       → not enrolled (propagated from getActiveEnrollment)
//   "expired"    → enrollment window passed (propagated)
//   "capped"     → watch-time budget exhausted (propagated); boundary matches
//                  heartbeat's inclusive >= so mint and heartbeat agree

import {
  getActiveEnrollment,
  type EnrollmentStore,
  type EnrollmentRow,
  type EnrollmentRefuseReason,
} from "@/shared/auth/enrollment-guard";

export interface LessonRow {
  id: string;
  type: "container" | "lesson";
  courseId: string;
  bunnyVideoId: string | null;
}

export interface LessonStore {
  findLessonById(lessonId: string): Promise<LessonRow | null>;
}

export type AuthorizeRefuseReason = "not_found" | EnrollmentRefuseReason;
// Expands to: "not_found" | "none" | "expired" | "capped"

export type AuthorizeResult =
  | { ok: true; bunnyVideoId: string; courseId: string; enrollment: EnrollmentRow }
  | { ok: false; reason: AuthorizeRefuseReason };

/**
 * Resolve a lessonId to a playable Bunny video and verify the user's enrollment.
 *
 * Returns the bunnyVideoId, courseId, and live enrollment on success; a typed
 * refusal otherwise. Both the mintToken and heartbeat route handlers call this
 * as their first step before doing any token signing or crediting.
 *
 * @param lessonStore      Store for ContentNode rows.
 * @param enrollmentStore  Store for Enrollment rows.
 * @param userId           Authenticated user's ID (from sessionGuard — caller's
 *                         responsibility to guard 401 before calling this).
 * @param lessonId         The lesson the user wants to watch.
 * @param now              Current time (defaults to new Date(); injectable for tests).
 */
export async function authorizeLesson(
  lessonStore: LessonStore,
  enrollmentStore: EnrollmentStore,
  userId: string,
  lessonId: string,
  now?: Date,
): Promise<AuthorizeResult> {
  const lesson = await lessonStore.findLessonById(lessonId);

  // Treat orphan (null), non-lesson container, and lesson-without-video as
  // equally "nothing to authorise" — no information leakage about existence.
  if (lesson === null || lesson.type !== "lesson" || lesson.bunnyVideoId === null) {
    return { ok: false, reason: "not_found" };
  }

  const { courseId, bunnyVideoId } = lesson;

  const enrollmentResult = await getActiveEnrollment(
    enrollmentStore,
    userId,
    courseId,
    now,
  );

  if (!enrollmentResult.ok) {
    return { ok: false, reason: enrollmentResult.reason };
  }

  return { ok: true, bunnyVideoId, courseId, enrollment: enrollmentResult.enrollment };
}
