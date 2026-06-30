// ---------------------------------------------------------------------------
// D5 — connection-aware gating for speculative thumbnail fetches.
//
// Decides whether the player may run SPECULATIVE sprite-sheet fetches — the
// scrubber's neighbor prefetch and the warm-on-ready cache prime. It must NEVER
// gate the on-demand hover fetch: when the user hovers/drags to a frame they
// explicitly want it, so that fetch always proceeds regardless of connection.
//
// The function is pure and takes the connection-info object as a param (the
// caller reads `navigator.connection` defensively at the call site and passes
// it in) so it can be unit-tested over the full matrix without stubbing
// navigator. The shape is a subset of NetworkInformation — only the two fields
// we gate on — because that interface is not in standard lib.dom.
// ---------------------------------------------------------------------------

export interface ConnectionInfo {
  /** Data Saver toggle (Save-Data: on). When true, skip speculative fetches. */
  saveData?: boolean;
  /** Effective connection class, e.g. "slow-2g" | "2g" | "3g" | "4g". */
  effectiveType?: string;
}

/**
 * True when speculative thumbnail prefetch/warm-on-ready is allowed.
 *
 * Skips (returns false) on a constrained connection: Save-Data on, or an
 * effectiveType of "2g"/"slow-2g". Otherwise allows. `navigator.connection` is
 * absent on iOS/Safari (Android-family only); when `conn` is undefined we
 * DEFAULT TO ALLOWING so the dominant mobile platform still warms the cache.
 */
export function shouldPrefetchThumbnails(
  conn: ConnectionInfo | undefined,
): boolean {
  if (!conn) return true; // API absent (iOS/Safari) → allow
  if (conn.saveData) return false;
  if (conn.effectiveType === "2g" || conn.effectiveType === "slow-2g") {
    return false;
  }
  return true;
}
