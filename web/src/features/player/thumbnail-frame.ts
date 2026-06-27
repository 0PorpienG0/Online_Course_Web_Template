// thumbnail-frame — Pure closed-form arithmetic to map a playback time to the
// exact sprite-sheet crop on a Bunny CDN seek storyboard.
//
// Background
// ----------
// Bunny CDN generates seek-preview thumbnails as 6×6 sprite sheets (not a VTT
// file and not individual JPEGs). The sheets are stored at seek/_0.jpg,
// seek/_1.jpg, etc., each holding up to 36 frames at ~2-second intervals.
//
// This module replaces a previous WebVTT-parsing approach (thumbnail-vtt.ts).
// There is no network request, no file to parse — just arithmetic over the
// video's duration and intrinsic dimensions.
//
// Single exported function:
//
//   thumbnailFrameFor(params)
//     Maps a playback time in seconds to the sprite-sheet URL + crop rectangle,
//     or null when the required metadata has not been loaded yet (duration=0 /
//     NaN, zero dimensions, empty baseUrl).
//
// Calibration note (see TILE_W / GRID / INTERVAL_DIVISOR constants below):
// Values were verified against lib 682662, video e0fbca65…, 1657 s. A multi-
// video robustness pass is documented and deferred — these should not be
// treated as universal Bunny constants without further evidence.

// ---------------------------------------------------------------------------
// Exported types
// ---------------------------------------------------------------------------

/**
 * The sprite-sheet crop rectangle for a single thumbnail frame.
 *
 * `url` is the sheet URL, **fragment-less** — crop coordinates live in the
 * x/y/w/h fields. The caller is responsible for any CSS `object-position` or
 * canvas scaling; this module works at native sheet resolution.
 */
export interface ThumbnailFrame {
  /** Sprite-sheet URL, no `#xywh` fragment — e.g. `".../seek/_0.jpg"`. */
  url: string;
  /** Crop origin X in the sheet (px, native sheet scale). */
  x: number;
  /** Crop origin Y in the sheet (px, native sheet scale). */
  y: number;
  /** Tile width in px (= TILE_W constant). */
  w: number;
  /** Tile height in px (= TILE_W × videoHeight/videoWidth). */
  h: number;
}

/**
 * Inputs required to compute a thumbnail frame.
 *
 * All values come from the player's metadata-loaded state. Pass zero /
 * empty strings before metadata loads — `thumbnailFrameFor` returns null
 * in those cases (see null-guard section below).
 */
export interface ThumbnailFrameParams {
  /** Playback position in seconds. */
  time: number;
  /** Total video duration in seconds (HTMLVideoElement.duration). */
  duration: number;
  /** Intrinsic video width  (e.g. 1280 for 16:9 720p). */
  videoWidth: number;
  /** Intrinsic video height (e.g. 720 for 16:9 720p). */
  videoHeight: number;
  /**
   * Directory base URL ending with `/`, e.g.
   * `"https://host.b-cdn.net/{videoId}/"`.
   *
   * Seek sheet paths are resolved relative to this directory using the WHATWG
   * URL constructor. Append any CDN tokens to the resolved URL **after**
   * calling `thumbnailFrameFor`; do not bake them into `baseUrl`.
   */
  baseUrl: string;
}

// ---------------------------------------------------------------------------
// Sprite-sheet constants
// ---------------------------------------------------------------------------
//
// Single-video verified: lib 682662, video e0fbca65…, 1657 s.
// TILE_W / GRID / INTERVAL_DIVISOR are Bunny CDN sheet-format constants.
// They MAY need a multi-video robustness pass before being treated as
// universal — this is documented here, not gated on.
// ---------------------------------------------------------------------------

/** Native tile width in pixels (Bunny writes 300 px tiles). */
const TILE_W = 300;

/**
 * Grid dimension — each sprite sheet is GRID × GRID tiles.
 * A single sheet therefore holds PER_SHEET = GRID² = 36 frames.
 */
const GRID = 6;

/** Frames per sheet (GRID²). */
const PER_SHEET = GRID * GRID; // 36

/**
 * Bunny generates one frame per INTERVAL_DIVISOR seconds of video.
 *
 * The frame count is floor(duration / INTERVAL_DIVISOR).
 * NOTE: Do NOT use the Bunny API `thumbnailCount` field — it is off by one.
 *       floor(duration / 2) is the ground-truth count.
 */
const INTERVAL_DIVISOR = 2;

// ---------------------------------------------------------------------------
// thumbnailFrameFor
// ---------------------------------------------------------------------------

/**
 * Return the sprite-sheet crop for `params.time`, or `null` when the
 * required metadata is not yet available.
 *
 * ### Null guards — "metadata not loaded" cases
 * Returns `null` immediately when any of the following hold:
 * - `duration` is not a positive finite number (0, negative, NaN, ±Infinity)
 * - `videoWidth` or `videoHeight` is not a positive finite number
 * - `baseUrl` is an empty string
 * - the derived frame `count` is ≤ 0 (e.g. very short videos < 2 s)
 *
 * ### Time clamping
 * `time` is clamped to the closed interval [0, duration]:
 * - `time < 0`       → frame 0 (first tile in the first sheet)
 * - `time ≥ duration`→ frame `count − 1` (last frame)
 *
 * ### URL
 * Built with `new URL("seek/_N.jpg", baseUrl).toString()` (WHATWG URL).
 * The result is **fragment-less** — the crop rectangle is in x/y/w/h only.
 *
 * @param params - See {@link ThumbnailFrameParams}.
 * @returns {@link ThumbnailFrame} with the crop, or `null`.
 */
export function thumbnailFrameFor(
  params: ThumbnailFrameParams,
): ThumbnailFrame | null {
  const { time, duration, videoWidth, videoHeight, baseUrl } = params;

  // ---------------------------------------------------------------------------
  // Guard: bail out until the video element has loaded its metadata.
  // isFinite rejects both NaN and ±Infinity in one call.
  // ---------------------------------------------------------------------------
  if (
    !isFinite(duration) || duration <= 0 ||
    !isFinite(videoWidth) || videoWidth <= 0 ||
    !isFinite(videoHeight) || videoHeight <= 0 ||
    baseUrl === ""
  ) {
    return null;
  }

  // ---------------------------------------------------------------------------
  // Tile dimensions.
  //
  // TILE_W is the Bunny constant. TILE_H preserves the video's aspect ratio,
  // e.g. 300 × (720/1280) = 168.75 px for a 16:9 1280×720 video.
  // ---------------------------------------------------------------------------
  const tileW = TILE_W;
  const tileH = TILE_W * (videoHeight / videoWidth);

  // ---------------------------------------------------------------------------
  // Frame count and interval.
  //
  // count  = floor(duration / INTERVAL_DIVISOR)  — ground truth, not API value.
  // interval = duration / count                  — derived, never hard-coded to 2.
  // ---------------------------------------------------------------------------
  const count = Math.floor(duration / INTERVAL_DIVISOR);
  if (count <= 0) return null;

  const interval = duration / count; // ≈ 2 s; exact value varies by duration

  // ---------------------------------------------------------------------------
  // Frame index — clamped to [0, count − 1].
  //
  // Math.floor(time / interval) may produce a value outside [0, count−1] when:
  //   time < 0          → negative index → clamp to 0
  //   time ≥ duration   → index ≥ count  → clamp to count−1
  // ---------------------------------------------------------------------------
  const frame = Math.min(
    Math.max(Math.floor(time / interval), 0),
    count - 1,
  );

  // ---------------------------------------------------------------------------
  // Sheet, slot, row, column.
  //
  //   sheet = floor(frame / PER_SHEET)       → sheet index (0, 1, 2, …)
  //   slot  = frame % PER_SHEET              → position within sheet [0, 35]
  //   row   = floor(slot / GRID)             → tile row   [0, 5]
  //   col   = slot % GRID                    → tile column [0, 5]
  // ---------------------------------------------------------------------------
  const sheet = Math.floor(frame / PER_SHEET);
  const slot  = frame % PER_SHEET;
  const row   = Math.floor(slot / GRID);
  const col   = slot % GRID;

  // ---------------------------------------------------------------------------
  // Crop origin in the sheet (px, native scale).
  // ---------------------------------------------------------------------------
  const x = col * tileW;
  const y = row * tileH;

  // ---------------------------------------------------------------------------
  // Sprite-sheet URL — fragment-less; resolved via WHATWG URL constructor.
  // "seek/_N.jpg" is resolved relative to baseUrl (which must end with "/").
  // ---------------------------------------------------------------------------
  const url = new URL(`seek/_${sheet}.jpg`, baseUrl).toString();

  return { url, x, y, w: tileW, h: tileH };
}

// ---------------------------------------------------------------------------
// Private geometry helper
// ---------------------------------------------------------------------------
//
// Applies the same null-guards as thumbnailFrameFor and returns the
// sheet-level geometry (frame index, sheet index, total sheet count) without
// the tile-level arithmetic needed for x/y/w/h.
//
// Both sheetUrlForTime and neighborSheetUrls delegate here so the guards and
// arithmetic live in exactly one place.
// ---------------------------------------------------------------------------

interface SheetGeometry {
  frame: number;
  sheet: number;
  totalSheets: number;
  baseUrl: string;
}

function sheetGeometryFor(params: ThumbnailFrameParams): SheetGeometry | null {
  const { time, duration, videoWidth, videoHeight, baseUrl } = params;

  // Same guards as thumbnailFrameFor — bail until video metadata has loaded.
  if (
    !isFinite(duration) || duration <= 0 ||
    !isFinite(videoWidth) || videoWidth <= 0 ||
    !isFinite(videoHeight) || videoHeight <= 0 ||
    baseUrl === ""
  ) {
    return null;
  }

  const count = Math.floor(duration / INTERVAL_DIVISOR);
  if (count <= 0) return null;

  const interval = duration / count;
  const frame = Math.min(
    Math.max(Math.floor(time / interval), 0),
    count - 1,
  );
  const sheet = Math.floor(frame / PER_SHEET);
  const totalSheets = Math.ceil(count / PER_SHEET);

  return { frame, sheet, totalSheets, baseUrl };
}

// ---------------------------------------------------------------------------
// sheetUrlForTime
// ---------------------------------------------------------------------------

/**
 * Return the fragment-less sprite-sheet URL containing the tile for
 * `params.time`, or `null` when metadata is not yet available.
 *
 * This is the sheet the current tile lives in — used by warm-on-ready to
 * ensure the sheet is already in cache before pixels are needed.
 *
 * ### Null conditions
 * Identical to {@link thumbnailFrameFor}: `duration` not positive-finite,
 * `videoWidth`/`videoHeight` not positive-finite, `baseUrl` empty, or derived
 * `count ≤ 0`.
 *
 * @param params - See {@link ThumbnailFrameParams}.
 * @returns Absolute, fragment-less sheet URL (e.g. `".../seek/_1.jpg"`), or `null`.
 */
export function sheetUrlForTime(
  params: ThumbnailFrameParams,
): string | null {
  const geo = sheetGeometryFor(params);
  if (geo === null) return null;
  return new URL(`seek/_${geo.sheet}.jpg`, geo.baseUrl).toString();
}

// ---------------------------------------------------------------------------
// neighborSheetUrls
// ---------------------------------------------------------------------------

/**
 * Return the fragment-less sheet URLs to prefetch: the adjacent sheets
 * `sheet − 1` and `sheet + 1`, each clamped to `[0, totalSheets − 1]`,
 * **excluding** the current sheet, de-duplicated, in ascending index order.
 *
 * Returns `[]` when metadata is absent **or** when there are no valid
 * neighbors — e.g. a single-sheet video where both candidate indices collapse
 * to the current sheet index after clamping.
 *
 * @param params - See {@link ThumbnailFrameParams}.
 * @returns 0, 1, or 2 absolute, fragment-less sheet URLs.
 */
export function neighborSheetUrls(
  params: ThumbnailFrameParams,
): string[] {
  const geo = sheetGeometryFor(params);
  if (geo === null) return [];

  const { sheet, totalSheets, baseUrl } = geo;

  // Candidate indices: one step back, one step forward — both clamped to the
  // valid range, then filtered to exclude the sheet we already have.
  const candidates = [sheet - 1, sheet + 1]
    .map((s) => Math.min(Math.max(s, 0), totalSheets - 1))
    .filter((s) => s !== sheet);

  // De-duplicate (can collide when both candidates clamp to the same value)
  // and sort ascending so callers receive a stable, predictable order.
  const unique = [...new Set(candidates)].sort((a, b) => a - b);
  return unique.map((s) => new URL(`seek/_${s}.jpg`, baseUrl).toString());
}
