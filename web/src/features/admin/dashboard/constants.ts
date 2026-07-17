// FROZEN CONTRACT — admin dashboard tuning constants.
// Shared by the data layer (thresholds) and the composites (limits, poll cadence).

/** lastSeenAt within this window counts as "watching now". Slightly above one heartbeat. */
export const LIVE_NOW_WINDOW_MS = 2 * 60 * 1000;

/** Client re-fetch cadence for the live-now lane (decision 3b: 30–60s). */
export const LIVE_NOW_POLL_MS = 45 * 1000;

/** watchSecondsUsed / watchCapSeconds >= this (and < 1 handled as over) => near cap. */
export const NEAR_CAP_RATIO = 0.9;

/** expiresAt within this window ahead of now (and not yet past) => near expiry. */
export const NEAR_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

/** Rows shown in a capped panel before the "ดูทั้งหมด" overflow (decision 7c). */
export const PANEL_ROW_LIMIT = 5;

/** Rows shown in the activity feed. */
export const ACTIVITY_ROW_LIMIT = 8;

/** Rows shown in the live-now list before overflow. */
export const LIVE_NOW_ROW_LIMIT = 6;
