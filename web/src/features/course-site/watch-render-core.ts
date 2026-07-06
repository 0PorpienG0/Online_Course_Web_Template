/**
 * Pure helper for the watch page's "no video yet" branch (T6).
 *
 * A freshly-authored lesson is title-only until PR-3 records a Bunny video,
 * so `bunnyVideoId` stays null in the interim. The watch page must not mount
 * <CoursePlayer> for such a lesson (it would fire client mint/heartbeat calls
 * against a video that doesn't exist) — this is the pure decision extracted
 * so it's unit-testable without booting a server component.
 */
export type WatchRenderMode = "coming_soon" | "player";

/**
 * Single source of truth for "does this lesson have a recorded video".
 *
 * PR-2 always writes `null` for a title-only lesson, but ""/whitespace-only
 * ids are rejected defensively too. Both `deriveWatchRender` below and the
 * outline mapper's `hasVideo` flag (course-outline-map.ts) consume this guard
 * so they can never drift from each other.
 */
export function hasRecordedVideo(bunnyVideoId: string | null): boolean {
  return bunnyVideoId !== null && bunnyVideoId.trim() !== "";
}

export function deriveWatchRender({
  bunnyVideoId,
}: {
  bunnyVideoId: string | null;
}): WatchRenderMode {
  return hasRecordedVideo(bunnyVideoId) ? "player" : "coming_soon";
}
