/**
 * T4 — injected fetch-shim (pure, testable core).
 *
 * Wraps `window.fetch` so that ONLY the two gated attestation endpoints, on
 * the app's OWN origin, get the four `x-shell-*` headers merged in. Every
 * other request (including all Bunny HLS segment/video traffic) must pass
 * through completely untouched — reconstructing a Request for those would
 * risk breaking streaming, so the non-gated path returns the original
 * arguments by reference, unmodified.
 *
 * This module has no DOM/Capacitor dependency so it can be unit tested with
 * plain fakes. `src/shim.ts` wires this up to the real `window.fetch` and the
 * native `Attest` plugin bridge for injection into the WebView.
 */

/** The only two endpoints that ever receive injected attestation headers. */
export const GATED_PATHS = [
  "/api/video-protect/mint",
  "/api/video-protect/heartbeat",
] as const;

const EXPECTED_HEADER_KEYS = [
  "x-shell-platform",
  "x-shell-version",
  "x-shell-ts",
  "x-shell-sig",
] as const;

export interface FetchShimDeps {
  /** The real, unwrapped `fetch` (e.g. `window.fetch.bind(window)`). */
  originalFetch: typeof fetch;
  /** Async native signer — resolves the 4 headers, or `{}` on failure. */
  sign: (method: string, path: string) => Promise<Record<string, string>>;
  /** The document's own origin (`location.origin`). */
  selfOrigin: string;
  /** Overridable for tests; defaults to the locked two-endpoint list. */
  gatedPaths?: readonly string[];
}

/** True iff `headers` is a plain object containing all 4 expected keys. */
function hasAllExpectedHeaders(headers: Record<string, string> | null | undefined): headers is Record<string, string> {
  if (!headers || typeof headers !== "object") return false;
  return EXPECTED_HEADER_KEYS.every((key) => typeof headers[key] === "string" && headers[key].length > 0);
}

/** Resolve the effective HTTP method for a fetch call, defaulting to GET. */
function resolveMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method;
  if (typeof Request !== "undefined" && input instanceof Request && input.method) {
    return input.method;
  }
  return "GET";
}

/** Attempt to resolve `input` to a URL against `selfOrigin`; null if unparseable. */
function tryResolveUrl(input: RequestInfo | URL, selfOrigin: string): URL | null {
  try {
    const raw =
      typeof Request !== "undefined" && input instanceof Request ? input.url : input;
    return new URL(raw as string | URL, selfOrigin);
  } catch {
    return null;
  }
}

/** Merge extra headers onto whatever header source the caller already supplied. */
function mergeHeaders(
  existing: HeadersInit | undefined,
  extra: Record<string, string>,
): Headers {
  const merged = new Headers(existing);
  for (const [key, value] of Object.entries(extra)) {
    merged.set(key, value);
  }
  return merged;
}

/**
 * Build a fetch-compatible function that signs only gated, same-origin
 * requests and otherwise passes its arguments through unmodified.
 */
export function createFetchShim(deps: FetchShimDeps): typeof fetch {
  const { originalFetch, sign, selfOrigin, gatedPaths = GATED_PATHS } = deps;

  return async function shimmedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url = tryResolveUrl(input, selfOrigin);

    const isGated =
      url !== null && url.origin === selfOrigin && gatedPaths.includes(url.pathname);

    if (!isGated) {
      return originalFetch(input, init);
    }

    const method = resolveMethod(input, init);

    let signedHeaders: Record<string, string> | null = null;
    try {
      const result = await sign(method, url!.pathname);
      if (hasAllExpectedHeaders(result)) {
        signedHeaders = result;
      }
    } catch {
      // Fail-safe: any thrown error from sign() falls back to unsigned.
      signedHeaders = null;
    }

    if (!signedHeaders) {
      // Native failure / empty result — send the ORIGINAL args unchanged.
      return originalFetch(input, init);
    }

    if (typeof Request !== "undefined" && input instanceof Request) {
      const merged = mergeHeaders(input.headers, signedHeaders);
      const signedRequest = new Request(input, { headers: merged });
      return originalFetch(signedRequest);
    }

    const merged = mergeHeaders(init?.headers, signedHeaders);
    return originalFetch(input, { ...init, headers: merged });
  };
}
