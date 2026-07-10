// ER5 — pure re-mint scheduling helper for the chapter-authoring player (T5).
//
// The authoring player mints a short-lived Bunny CDN stream token from
// POST /api/admin/chapters/mint and must re-mint it BEFORE it expires so HLS
// segment/playlist requests never 403-stall mid-scrub. Unlike the student
// watch player (which re-mints on a heartbeat interval and carries a playback
// lease + watch-cap), this admin authoring context issues NO heartbeat and NO
// lease — it simply schedules a single timer that fires a fresh mint a small
// buffer before the current token's expiry.
//
// This function is the pure arithmetic behind that timer: given the token's
// absolute expiry, the current time, and a safety buffer, it returns how long
// (in MILLISECONDS) to wait before re-minting.
//
// Units (matches the video-protect token convention — TokenValue.expires and
// the Bunny `expires` query param are both Unix SECONDS; see
// features/video-protect/token-ref.ts):
//   - expiresSeconds — absolute token expiry, Unix SECONDS.
//   - nowSeconds     — current wall-clock time, Unix SECONDS (Date.now() / 1000).
//   - bufferSeconds  — re-mint this many SECONDS before expiry.
//   - return         — delay in MILLISECONDS (so it can feed setTimeout directly),
//                      clamped to >= 0 so an already-expired token re-mints
//                      immediately rather than scheduling a negative timeout.

/**
 * Milliseconds until the mint token should be re-fetched:
 * `(expires - buffer) - now`, clamped to `>= 0`, converted seconds → ms.
 *
 * All inputs are in seconds; the return value is in milliseconds.
 */
export function computeRefreshDelay(
  expiresSeconds: number,
  nowSeconds: number,
  bufferSeconds: number,
): number {
  const delaySeconds = expiresSeconds - bufferSeconds - nowSeconds;
  return Math.max(0, delaySeconds) * 1000;
}
