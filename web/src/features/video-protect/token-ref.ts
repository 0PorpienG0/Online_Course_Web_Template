// Shared token-ref type used by both the hls-loader (reads on every request)
// and the controller (writes on every successful heartbeat response).
//
// Design contract (Decision 2 / CC-4):
//   - The loader reads `ref.current` EACH call (no closure capture of the value).
//   - The controller overwrites `ref.current` when the heartbeat responds with a
//     new token; the object identity of the ref stays stable.
//   - This guarantees that a token rotation is transparent to hls.js: the next
//     segment request picks up the new token without reloading the source.
//
// `appendToken` is kept pure and synchronous so TC4 (loader ref-freshness test)
// can drive it directly without involving hls.js at all.

/** A Bunny CDN token value and its absolute expiry (Unix seconds). */
export interface TokenValue {
  token: string;
  /** Absolute expiry as a Unix timestamp in seconds. */
  expires: number;
}

/**
 * A mutable ref cell for the current token.
 *
 * The controller holds one instance; the loader receives a reference to it.
 * `current` is null before the first successful heartbeat.
 */
export interface TokenRef {
  current: TokenValue | null;
}

/**
 * Create a new token ref, optionally pre-seeded with an initial value.
 *
 * The player calls this once, passes the ref to both the controller and the
 * loader config factory, then forgets about it — mutations flow automatically.
 */
export function createTokenRef(initial?: TokenValue | null): TokenRef {
  return { current: initial ?? null };
}

/**
 * Append `?token=&expires=` query params to `url`, reading fresh values from
 * `ref.current` on every call.
 *
 * - Returns `url` unchanged when `ref.current` is null (no token yet).
 * - Handles URLs that already carry a `?` (appends with `&`).
 * - Pure and synchronous — safe to call inside a hot loader path.
 */
export function appendToken(url: string, ref: TokenRef): string {
  if (ref.current === null) {
    return url;
  }
  const { token, expires } = ref.current;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}token=${encodeURIComponent(token)}&expires=${expires}`;
}
