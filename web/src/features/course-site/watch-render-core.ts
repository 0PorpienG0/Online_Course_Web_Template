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

export function deriveWatchRender({
  bunnyVideoId,
}: {
  bunnyVideoId: string | null;
}): WatchRenderMode {
  return bunnyVideoId === null ? "coming_soon" : "player";
}
