// Lane D — seeded-PRNG watermark drift.
//
// The watermark block repositions every ~4–6 s to a new pseudo-random location
// on the video frame. Using a seeded PRNG (NOT Math.random, NOT CSS keyframes)
// means:
//   1. The sequence is deterministic from session.id — the same viewer always
//      follows the same path, which strengthens traceability.
//   2. The sequence is different for every viewer — fingerprinting works even
//      if two viewers record the same moment of video.
//   3. Tests can assert exact positions for any given seed + step (no flakiness).
//
// PRNG choice: xmur3 string-hash to seed mulberry32, a well-known fast 32-bit
// PRNG with good statistical properties and a tiny footprint. Neither function
// uses Math.random() or Date.now().
//
// References:
//   https://github.com/bryc/code/blob/master/jshash/PRNGs.md  (mulberry32)
//   https://github.com/bryc/code/blob/master/jshash/PRNGs.md  (xmur3)

// ---------------------------------------------------------------------------
// Safe-bounds constants — exported so overlay + tests can share them.
// Leave room for the watermark block's own width/height so it never clips.
// ---------------------------------------------------------------------------

/** Minimum x offset (% of container width). */
export const DRIFT_X_MIN = 0;
/** Maximum x offset (% of container width). Leaves ~20% for block width. */
export const DRIFT_X_MAX = 80;
/** Minimum y offset (% of container height). */
export const DRIFT_Y_MIN = 0;
/** Maximum y offset (% of container height). Leaves ~20% for block height + control bar strip. */
export const DRIFT_Y_MAX = 80;

// ---------------------------------------------------------------------------
// PRNG internals — not exported (implementation detail).
// ---------------------------------------------------------------------------

/**
 * xmur3: produces a seeded uint32 generator from an arbitrary string.
 * Returns a function that, called N times, produces the Nth output.
 * This is used only once per seed to obtain the initial state for mulberry32.
 */
function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

/**
 * mulberry32: a fast, high-quality 32-bit PRNG. Accepts a uint32 seed and
 * returns a function that emits the next float in [0, 1) on each call.
 */
function mulberry32(seed: number): () => number {
  let s = seed;
  return function () {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * A single on-frame position expressed as percentages of the container's
 * width and height. Passed directly to `transform: translate(xPct%, yPct%)`.
 */
export interface DriftPosition {
  /** Horizontal offset as a percentage of the container width. */
  xPct: number;
  /** Vertical offset as a percentage of the container height. */
  yPct: number;
}

/**
 * Return the Nth drift position for a given seed.
 *
 * Calling this function with the same (seed, step) pair always returns the
 * same position — there is no mutable state. The overlay advances `step` by
 * one each timer tick to walk forward through the sequence.
 *
 * Positions are clamped to the exported safe bounds so the block never clips
 * off-frame.
 *
 * @param seed   Session identifier string — drives the PRNG.
 * @param step   Zero-based position index in the drift sequence.
 * @returns      `{ xPct, yPct }` within [DRIFT_X_MIN, DRIFT_X_MAX] × [DRIFT_Y_MIN, DRIFT_Y_MAX].
 */
export function driftPosition(seed: string, step: number): DriftPosition {
  // Build a deterministic seed state from the string.
  const hashFn = xmur3(seed);
  const seedValue = hashFn();

  // Advance the PRNG (step * 2) times so each step uses a fresh pair of
  // independent values (one for x, one for y).
  const rand = mulberry32(seedValue);
  // Advance past all previous steps.
  for (let i = 0; i < step * 2; i++) {
    rand();
  }

  const rawX = rand(); // float [0, 1)
  const rawY = rand(); // float [0, 1)

  const xPct = DRIFT_X_MIN + rawX * (DRIFT_X_MAX - DRIFT_X_MIN);
  const yPct = DRIFT_Y_MIN + rawY * (DRIFT_Y_MAX - DRIFT_Y_MIN);

  return { xPct, yPct };
}
