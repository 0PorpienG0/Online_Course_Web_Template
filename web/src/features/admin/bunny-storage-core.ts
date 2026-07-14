// F9 — pure validation/key/url helpers for the admin course-thumbnail Bunny
// Storage upload. No I/O, no "server-only" — factored out of bunny-storage.ts
// (the server-only HTTP wrapper) so the decision logic is unit-testable
// without stubbing fetch/env, same split as bunny-stream.ts's mapBunnyStatus.

/** Allowed thumbnail image extensions, derived 1:1 from the allowed mime types. */
export type ThumbnailExt = "jpg" | "png" | "webp";

export type ValidateThumbnailResult =
  | { ok: true; ext: ThumbnailExt }
  | { ok: false; reason: "unsupported_type" }
  | { ok: false; reason: "too_large" };

const MIME_TO_EXT: Record<string, ThumbnailExt> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** 5 MB — generous for a course-catalog thumbnail, small enough for a single
 * non-resumable PUT (unlike the multi-GB video uploads, which use TUS). */
export const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024;

/**
 * Validate a browser-supplied thumbnail image before it's ever sent to
 * Bunny. Type is checked before size so an unsupported+oversized file reports
 * "unsupported_type" (the more actionable of the two — no point telling the
 * user to shrink a file type we'll never accept).
 */
export function validateThumbnail(input: { type: string; size: number }): ValidateThumbnailResult {
  const ext = MIME_TO_EXT[input.type];
  if (!ext) {
    return { ok: false, reason: "unsupported_type" };
  }
  if (input.size > MAX_THUMBNAIL_BYTES) {
    return { ok: false, reason: "too_large" };
  }
  return { ok: true, ext };
}

/**
 * Object key for a course thumbnail. `timestamp` is a caller-supplied
 * cache-bust (Date.now() in the real caller) so replacing a thumbnail always
 * gets a fresh key/URL — no stale CDN edge cache serving the old image under
 * a reused path.
 *
 * `courseId` is URL-encoded so a value containing `/` or `..` can't reshape
 * the storage path (traversal / escaping the `course-thumbnails/` prefix). A
 * real course id is a cuid, for which this is a no-op; the guard only matters
 * for a malicious admin-supplied id (teachers are ownership-gated to real
 * courses upstream).
 */
export function thumbnailObjectKey(courseId: string, ext: ThumbnailExt, timestamp: number): string {
  return `course-thumbnails/${encodeURIComponent(courseId)}-${timestamp}.${ext}`;
}

/** Join a Bunny pull-zone base URL and an object key, tolerating a trailing
 * slash on the base so env-var formatting mistakes don't produce `//`. */
export function joinPullZoneUrl(pullZoneBaseUrl: string, key: string): string {
  const base = pullZoneBaseUrl.endsWith("/") ? pullZoneBaseUrl.slice(0, -1) : pullZoneBaseUrl;
  return `${base}/${key}`;
}
