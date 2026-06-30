// Duration-aware chapter normalization and lookup for the HLS.js video player.
//
// Two entry points:
//   normalizeChapters(raw, duration) — one memoized call in CoursePlayer,
//     returns [] until duration is known (Q8 fallback) and whenever fewer than
//     2 usable chapters result (Q4/Q8 render-nothing threshold).
//   chapterIndexAt(chapters, time)   — called on every timeupdate, must be O(n)
//     and allocation-free.

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** Authored chapter shape — only start and title are provided by the lesson. */
export interface Chapter {
  /** Start time in seconds. */
  start: number;
  /** Display title. */
  title: string;
}

/** Fully resolved chapter with a derived end time. */
export interface NormalizedChapter {
  start: number; // seconds, sorted ascending; first chapter always starts at 0
  end: number;   // seconds; = next chapter's start, last = duration
  title: string;
}

/** Title given to a synthesized leading 0:00 chapter when the earliest
 *  authored chapter does not start at 0 (Q4). */
export const SYNTHESIZED_FIRST_TITLE = "Intro";

// ---------------------------------------------------------------------------
// dbChaptersToProps
// ---------------------------------------------------------------------------

/** A chapter row as projected from the DB (Prisma select). */
export interface DbChapterRow {
  startSeconds: number;
  title: string;
}

/**
 * Map DB chapter rows to the player's authored Chapter shape.
 * Pure 1:1 mapping — startSeconds -> start. Order is preserved exactly as given
 * (the DB query already orders by startSeconds asc; this function does NOT sort,
 * dedupe, or filter — normalizeChapters handles all of that downstream).
 */
export function dbChaptersToProps(rows: DbChapterRow[]): Chapter[] {
  return rows.map((r) => ({ start: r.startSeconds, title: r.title }));
}

// ---------------------------------------------------------------------------
// normalizeChapters
// ---------------------------------------------------------------------------

/**
 * Produce a sorted, end-resolved chapter array from raw lesson data.
 *
 * Returns `[]` (render nothing / continuous rail) when:
 *   - duration is not a finite positive number (e.g. NaN before metadata loads), OR
 *   - fewer than 2 usable chapters result after all normalization steps.
 *
 * Normalization steps (applied in order):
 *   1. duration ≤ 0 or non-finite → return []
 *   2. Drop entries whose start is non-finite or < 0
 *   3. Drop entries whose start ≥ duration
 *   4. Sort ascending by start
 *   5. Dedupe: keep the FIRST entry at each distinct start, drop later dupes
 *   6. If earliest kept start > 0, prepend { start: 0, title: SYNTHESIZED_FIRST_TITLE }
 *   7. Derive ends: each end = next start; last end = duration
 *   8. Drop zero-length segments (end ≤ start) — safety net after clamping
 *   9. length < 2 → return []
 */
export function normalizeChapters(
  raw: Chapter[] | undefined,
  duration: number,
): NormalizedChapter[] {
  // Step 1: reject a non-usable duration before touching raw data.
  if (!Number.isFinite(duration) || duration <= 0) return [];

  // Step 2: drop non-finite or negative starts.
  const valid = (raw ?? []).filter(
    (c) => Number.isFinite(c.start) && c.start >= 0,
  );

  // Step 3: drop starts at or beyond duration (lazy clamp — Q4).
  const clamped = valid.filter((c) => c.start < duration);

  // Step 4: sort ascending.
  const sorted = clamped.slice().sort((a, b) => a.start - b.start);

  // Step 5: keep only the first entry at each distinct start.
  const deduped: Chapter[] = [];
  for (const c of sorted) {
    if (deduped.length === 0 || deduped[deduped.length - 1].start !== c.start) {
      deduped.push(c);
    }
  }

  // Step 6: synthesize a leading chapter if the earliest start is not 0.
  if (deduped.length === 0 || deduped[0].start > 0) {
    deduped.unshift({ start: 0, title: SYNTHESIZED_FIRST_TITLE });
  }

  // Step 7: derive end times — each chapter ends where the next begins;
  // the last chapter ends at duration.
  const withEnds: NormalizedChapter[] = deduped.map((c, i) => ({
    start: c.start,
    end: i < deduped.length - 1 ? deduped[i + 1].start : duration,
    title: c.title,
  }));

  // Step 8: drop zero-length segments (safety net).
  const nonZero = withEnds.filter((c) => c.end > c.start);

  // Step 9: render nothing below 2 chapters (Q8 threshold).
  if (nonZero.length < 2) return [];

  return nonZero;
}

// ---------------------------------------------------------------------------
// chapterIndexAt
// ---------------------------------------------------------------------------

/**
 * Return the index of the chapter whose range spans `time`
 * (i.e. `start <= time < end`), clamped to the last chapter for times at or
 * after its start.
 *
 * - Returns -1 for an empty array.
 * - Never returns -1 for a non-empty array when `time >= 0` (the first chapter
 *   always starts at 0 after normalization).
 * - `time < 0` clamps to index 0 (first chapter).
 * - `time >= duration` clamps to the last index.
 *
 * O(n) linear scan — chapters arrays are typically small (< 20 entries).
 */
export function chapterIndexAt(
  chapters: NormalizedChapter[],
  time: number,
): number {
  if (chapters.length === 0) return -1;

  // Walk forward, updating idx for every chapter whose start ≤ time.
  // When a chapter's start exceeds time we have passed the target — stop.
  // The initial value 0 provides the below-zero clamp for free: if no start
  // satisfies the condition (only possible when time < chapters[0].start),
  // we return 0 (the first chapter).
  let idx = 0;
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].start <= time) {
      idx = i;
    } else {
      break; // chapters are sorted ascending; no later start can qualify
    }
  }

  return idx;
}
