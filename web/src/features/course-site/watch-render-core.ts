/**
 * Pure helper for the watch page's "no video yet" branch (T6).
 *
 * A freshly-authored lesson is title-only until PR-3 records a Bunny video,
 * so `bunnyVideoId` stays null in the interim. The watch page must not mount
 * <CoursePlayer> for such a lesson (it would fire client mint/heartbeat calls
 * against a video that doesn't exist) — this is the pure decision extracted
 * so it's unit-testable without booting a server component.
 *
 * PR-3A: a `bunnyVideoId` guid is assigned the moment upload STARTS, well
 * before Bunny finishes transcoding it into a playable asset. Gating on guid
 * presence alone would mount <CoursePlayer> against a video that 404s.
 * Playability MUST gate on `bunnyStatus === 'finished'`, not guid presence.
 */
export type WatchRenderMode = "coming_soon" | "player";

/**
 * Single source of truth for "does this lesson have a recorded, PLAYABLE
 * video".
 *
 * PR-2 always writes `null` for a title-only lesson, but ""/whitespace-only
 * ids are rejected defensively too. A non-blank guid is necessary but not
 * sufficient: the video is only playable once Bunny has finished transcoding
 * it, signaled by `bunnyStatus === 'finished'`. Both `deriveWatchRender`
 * below and the outline mapper's `hasVideo` flag (course-outline-map.ts)
 * consume this guard so they can never drift from each other.
 */
export function hasRecordedVideo(
  bunnyVideoId: string | null,
  bunnyStatus: string | null,
): boolean {
  return (
    bunnyVideoId !== null &&
    bunnyVideoId.trim() !== "" &&
    bunnyStatus === "finished"
  );
}

export function deriveWatchRender({
  bunnyVideoId,
  bunnyStatus,
}: {
  bunnyVideoId: string | null;
  bunnyStatus: string | null;
}): WatchRenderMode {
  return hasRecordedVideo(bunnyVideoId, bunnyStatus) ? "player" : "coming_soon";
}
