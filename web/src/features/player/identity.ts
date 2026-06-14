// Lane D — watermark identity primitives.
//
// Owns the canonical maskedSampleId algorithm and the WatermarkIdentity
// interface consumed by the overlay. This is the authoritative implementation;
// the throwaway player-mock.tsx copy has been deleted (Lane D integration).
//
// Stability guarantee: the E2E suite asserts the output format; do NOT change
// the algorithm without updating the E2E golden value.

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * The identity data the watermark overlay consumes. Assembled by the
 * orchestrator (another agent) from the authenticated session.
 */
export interface WatermarkIdentity {
  /** Human-readable display name shown on the watermark block. */
  name: string;
  /** Email address shown on the watermark block. */
  email: string;
  /** Stable masked sample ID derived from the email (not a real citizen ID). */
  maskedId: string;
  /**
   * Seed for the drift PRNG — set to session.id so the watermark's movement
   * pattern is deterministic and unique per session (viewer-traceable).
   */
  seed: string;
}

// ---------------------------------------------------------------------------
// maskedSampleId
// ---------------------------------------------------------------------------

/**
 * Derive a stable masked sample ID from the viewer's email address.
 *
 * Algorithm: polynomial rolling hash (multiplier=31, mod=10000) over each
 * UTF-16 code unit of the email string. Result is left-padded to 4 decimal
 * digits and prefixed with "ID ••• ••• ".
 *
 * The output looks like `ID ••• ••• 0427`. Because it is fully determined by
 * the email it is consistent across sessions and stable across deployments —
 * useful as a soft fingerprint without exposing the real email verbatim in
 * server logs.
 *
 * Stability: the E2E suite asserts the exact output format; do NOT change the
 * algorithm without updating E2E golden values.
 *
 * @param email  The authenticated user's email address.
 * @returns      A string matching `/^ID ••• ••• \d{4}$/`.
 */
export function maskedSampleId(email: string): string {
  let n = 0;
  for (let i = 0; i < email.length; i++) {
    n = (n * 31 + email.charCodeAt(i)) % 10000;
  }
  return `ID ••• ••• ${n.toString().padStart(4, "0")}`;
}
