// TC6 — video-protect module constants. Three tunables govern the re-mint cadence;
// they must satisfy the invariant chain:
//
//   BEAT_SECONDS <= MAX_INTERVAL_SECONDS   (a normal beat is never clamped)
//   MAX_INTERVAL_SECONDS * 2 <= TOKEN_TTL_SECONDS  (headroom: ≥1 dropped beat before a gap)
//
// Current values: 15 ≤ 30 ≤ 150 (TOKEN_TTL=300 >> 2×MAX_INTERVAL=60). Concretely:
//   - BEAT=15s  → device-boot lands within ~one beat; cap precision ±15s.
//   - MAX_INTERVAL=30s (= 2×BEAT) → a normal beat is never clamped; a single
//     dropped beat credits exactly 30s (fair).
//   - TTL=300s (= 20 beats headroom) → ~19 consecutive beat failures before a
//     gap-free re-mint fails; also the "stolen URL dies in minutes" figure (§10).
//
// These live in `features/video-protect`, not `site.config` (Phase 7 concern).
// Env-overridable in Phase 4 (re-mint cadence TODO).

/** How often the client fires a heartbeat, in seconds. */
export const BEAT_SECONDS = 15;

/**
 * Maximum seconds credited per heartbeat interval. Caps the credit for a long
 * pause / dropped beats so honest usage is not over-counted. Must be ≥ BEAT_SECONDS
 * (so a normal beat is never clamped) and ≤ TOKEN_TTL_SECONDS / 2 (headroom).
 */
export const MAX_INTERVAL_SECONDS = 30;

/**
 * Bunny CDN token time-to-live, in seconds. The mint and re-mint endpoints sign
 * tokens with this expiry. Must be ≥ MAX_INTERVAL_SECONDS * 2 to guarantee at
 * least one dropped beat of headroom before a gap-free re-mint fails.
 */
export const TOKEN_TTL_SECONDS = 300;

/**
 * Bunny CDN token TTL for SEEK-PREVIEW thumbnails, in seconds (~6 hours).
 *
 * Deliberately decoupled from the stream `TOKEN_TTL_SECONDS` invariant chain.
 * The stream token is short-lived and rotated every heartbeat so a leaked stream
 * URL dies in minutes. Seek sprite sheets are low-value and re-fetched constantly,
 * so their token is instead minted ONCE and never rotated: a stable, long-lived
 * URL lets the browser HTTP cache key on it (rotation would bust the cache on
 * every beat for byte-identical sheets).
 */
export const THUMB_TOKEN_TTL_SECONDS = 21600;

/**
 * Below this many seconds of remaining watch budget, the player surfaces a
 * quiet warning chip. Single threshold, no escalation. Inclusive: the chip
 * shows at exactly this value.
 */
export const WATCH_WARNING_THRESHOLD_SECONDS = 600;
