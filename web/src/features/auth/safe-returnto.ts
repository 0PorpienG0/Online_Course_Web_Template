// LE-2 — safe(returnTo). Sanitises the user-controlled `?returnTo=` login param
// into a safe same-origin redirect target. Returns the value only when it is an
// absolute path on our own origin; anything that could leave the origin (a full
// URL, a protocol-relative `//host`, a `javascript:`/`data:` scheme, a backslash
// trick browsers normalise to `/`) falls back to `/`. This closes the
// open-redirect that a redirect-back through our own trusted login would
// otherwise open. Tested ★★★ against the full attack matrix (safe-returnto.test).
export function safeReturnTo(
  value: string | null | undefined,
  fallback = "/",
): string {
  if (!value) return fallback;
  // Must be an absolute path. Rejects relative paths, bare hosts, and any
  // scheme (`https:`, `javascript:`, `data:` …) since none start with "/".
  if (!value.startsWith("/")) return fallback;
  // Reject protocol-relative `//host` and `/\host` (browsers treat `\` as `/`),
  // which would otherwise navigate off-origin despite the leading slash.
  if (value.startsWith("//")) return fallback;
  if (value.includes("\\")) return fallback;
  return value;
}
