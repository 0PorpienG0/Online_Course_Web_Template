// Branch A — Attestation seam for the video-protect gate.
//
// ============================================================================
// THIS IS A NO-OP PLACEHOLDER. ATTESTATION IS NOT ENFORCED YET.
// ============================================================================
//
// A future native-shell attestation (HMAC) will verify that heartbeat/mint
// requests actually originate from a legitimate app shell (Capacitor/Electron),
// not a bare browser or a scripted client. That HMAC does not exist yet and the
// native shells are not built (see shell-architecture-grilled-decisions).
//
// `attestPlaybackContext` below deliberately, unconditionally returns
// `{ ok: true }` — it FAILS OPEN. This is intentional and REQUIRED right now:
// the web player has no shell to attest, so failing closed here would brick
// every existing viewer. Do not "fix" this to fail closed without first
// shipping the native shells and their signing keys.
//
// The `{ ok: false, reason: "unattested" }` branch of the return type exists
// ONLY so call sites (heartbeat/mint routes) are already wired to enforce the
// real check the moment it drops in — see the call sites for the 403 handling
// that is dead code today and becomes live the day this function starts doing
// real verification.
//
// When the real check lands, this function is where it goes: read a signed
// header off `request` (e.g. an HMAC over method+path+timestamp keyed by a
// per-shell secret), verify it, and return `{ ok: false, reason: "unattested" }`
// on failure instead of always `{ ok: true }`. No call site changes required.

export type AttestResult = { ok: true } | { ok: false; reason: "unattested" };

/**
 * NO-OP, FAIL-OPEN placeholder for shell attestation. Always returns
 * `{ ok: true }`. See file header — this is intentional until native shells
 * (and their real HMAC verification) exist.
 */
export async function attestPlaybackContext(
  request: Request,
): Promise<AttestResult> {
  // Intentionally ignores `request` — no header is read, no signature is
  // checked. The parameter is kept so the real implementation can read a
  // header off it later without changing the function signature or call sites.
  void request;
  return { ok: true };
}
