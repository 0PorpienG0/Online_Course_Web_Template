// Lane D — formatTime: convert a raw seconds value to a human-readable
// duration string suitable for a video control bar time display.
//
// Format:
//   < 3600 seconds  →  "m:ss"     (e.g. 65 → "1:05")
//   ≥ 3600 seconds  →  "h:mm:ss"  (e.g. 3661 → "1:01:01")
//
// Edge cases:
//   NaN / Infinity / negative → "0:00"

/**
 * Format a seconds value as a video-player time string.
 *
 * Returns "m:ss" for values under one hour, and "h:mm:ss" for one hour or
 * more. NaN, Infinity, and negative inputs all return "0:00".
 */
export function formatTime(seconds: number): string {
  // Guard: reject non-finite and negative inputs.
  if (!isFinite(seconds) || seconds < 0) {
    return "0:00";
  }

  // Truncate to whole seconds (floor, not round, so 1:05.9 stays 1:05).
  const total = Math.floor(seconds);

  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  const ss = String(s).padStart(2, "0");

  if (h > 0) {
    // "h:mm:ss"
    const mm = String(m).padStart(2, "0");
    return `${h}:${mm}:${ss}`;
  }

  // "m:ss" — minutes are NOT zero-padded.
  return `${m}:${ss}`;
}
