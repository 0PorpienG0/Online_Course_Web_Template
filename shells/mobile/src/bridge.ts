import { registerPlugin } from "@capacitor/core";

/**
 * AM1 / ER2 — async native signing bridge (JS side).
 *
 * `sign()` calls into the native `AttestPlugin` (Kotlin) which holds the
 * HMAC secret and returns only the four freshly-computed `x-shell-*`
 * headers. The secret itself never crosses into JS. Capacitor plugin calls
 * are inherently async message-passing (not a synchronous JS interface), so
 * this already satisfies the async contract a future iOS/WKWebView re-host
 * will need to match with zero shim rewrite.
 *
 * On any native-side failure the plugin resolves an empty object rather than
 * rejecting (fail-safe) — callers (the fetch-shim, T4) should treat a
 * missing header key as "send unsigned", not as an error to surface.
 */
export interface AttestPlugin {
  sign(options: { method: string; path: string }): Promise<Record<string, string>>;
}

export const Attest = registerPlugin<AttestPlugin>("Attest");
