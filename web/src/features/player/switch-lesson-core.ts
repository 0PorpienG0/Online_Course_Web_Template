// T4 — pure mapping from a WatchPayload verdict to a client-facing
// SwitchLessonResult. No I/O, no "use server": this module only decides WHAT
// the in-place lesson-swap action returns, never HOW it gets the data.
//
// Why this exists as a separate pure module (mirrors save-position-core.ts):
// the interesting behaviour here — "which WatchPayload kinds roll the client
// back vs. render in place" — is exactly the kind of branching logic that
// should be unit-testable without mocking Prisma, sessionGuard, or Next's
// server-action machinery.

import type { WatchPayload } from "./load-watch-payload";
import type { CourseOutline, OutlineSummary } from "./outline-core";
import type { Chapter } from "./chapters";

// ---------------------------------------------------------------------------
// SwitchLessonResult
// ---------------------------------------------------------------------------

/**
 * The in-place lesson-swap action's return shape. Fully discriminated on
 * `ok` so client code can narrow with a single `if (result.ok)`.
 *
 * `ok: true`  — the swap succeeded; carries everything the shell needs to
 *               re-mint playback for the new lesson AND warm its local
 *               outline mirror (resume position, chapters, updated rail
 *               summary/total).
 * `ok: false` — the client must react per `reason`:
 *   - "no_access"   — enrollment was revoked mid-session (or the session
 *                      itself is no longer valid). Roll the optimistic swap
 *                      back to the previous lesson.
 *   - "coming_soon" — the NEW lesson has no recorded video yet. Do NOT roll
 *                      back — render the coming-soon card in place for the
 *                      lesson the user just selected.
 *   - "not_found"   — the lesson id doesn't resolve (deleted, bad id, etc).
 *                      Roll back.
 *   - "error"       — the action threw or the loader failed unexpectedly.
 *                      Roll back and keep the old rail. This is the branch
 *                      that did not exist before T4: previously a thrown or
 *                      500-ing action left the client with no signal at all,
 *                      so the optimistic UI stayed permanently stale.
 */
export type SwitchLessonResult =
  | {
      ok: true;
      lessonId: string;
      title: string;
      initialPositionSeconds: number;
      nextLessonId: string | null;
      chapters: Chapter[];
      outline: CourseOutline;
      summary: OutlineSummary;
      courseTotal: string | null;
    }
  | {
      ok: false;
      reason: "no_access" | "coming_soon" | "not_found" | "error";
    };

// ---------------------------------------------------------------------------
// mapWatchPayloadToSwitchResult
// ---------------------------------------------------------------------------

/**
 * Maps a resolved WatchPayload (the same security-gated verdict the watch
 * page's server render uses) onto the client-facing SwitchLessonResult.
 *
 * Pure 1:1 mapping of WatchPayload.kind -> SwitchLessonResult; no additional
 * decisions are made here. The "error" reason is NOT produced by this
 * function — it only ever comes from the action's catch block, since a
 * resolved WatchPayload by definition means loadWatchPayload didn't throw.
 */
export function mapWatchPayloadToSwitchResult(
  payload: WatchPayload,
): SwitchLessonResult {
  switch (payload.kind) {
    case "not_found":
      return { ok: false, reason: "not_found" };

    case "no_access":
      return { ok: false, reason: "no_access" };

    case "coming_soon":
      return { ok: false, reason: "coming_soon" };

    case "ok":
      return {
        ok: true,
        lessonId: payload.lessonId,
        title: payload.title,
        initialPositionSeconds: payload.initialPositionSeconds,
        nextLessonId: payload.nextLessonId,
        chapters: payload.chapters,
        outline: payload.outline,
        summary: payload.summary,
        courseTotal: payload.courseTotal,
      };
  }
}
