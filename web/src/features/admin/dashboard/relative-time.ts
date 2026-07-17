// PURE Thai relative-time formatting for the admin dashboard. Consumed by the
// live-now list (freshness label) and the activity feed (event age). No I/O —
// pass `now` explicitly rather than reading the clock here, so callers (and
// their tests) control it.

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const rtf = new Intl.RelativeTimeFormat("th", { numeric: "auto" });

/**
 * Format `from` relative to `now` in Thai, choosing the largest sensible
 * unit: seconds under a minute, minutes under an hour, hours under a day,
 * otherwise days. A `from` in the past yields a negative value (e.g. "5
 * วินาทีที่แล้ว"); a `from` in the future yields a positive one.
 */
export function formatThaiRelative(from: Date, now: Date): string {
  const diffMs = from.getTime() - now.getTime();
  const absMs = Math.abs(diffMs);

  if (absMs < MINUTE_MS) {
    return rtf.format(Math.round(diffMs / 1000), "second");
  }
  if (absMs < HOUR_MS) {
    return rtf.format(Math.round(diffMs / MINUTE_MS), "minute");
  }
  if (absMs < DAY_MS) {
    return rtf.format(Math.round(diffMs / HOUR_MS), "hour");
  }
  return rtf.format(Math.round(diffMs / DAY_MS), "day");
}
