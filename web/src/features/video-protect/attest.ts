// S1/D2/T2 — Attestation seam for the video-protect gate.
//
// ============================================================================
// REAL VERIFICATION IS IMPLEMENTED. ENFORCEMENT IS STILL OFF BY DEFAULT.
// ============================================================================
//
// `attestPlaybackContext` verifies a signed request header set
// (`x-shell-platform`, `x-shell-version`, `x-shell-ts`, `x-shell-sig`) using
// the shared HMAC primitive in `attest-hmac.ts` (see there for the exact
// wire contract and the D2 golden-vector anti-drift mechanism shared with
// the Electron shell's independent implementation).
//
// Whether a bad verdict actually blocks the request is gated by the
// `ATTEST_ENFORCE` env var (default OFF/fail-open):
//
//   ATTEST_ENFORCE unset, or anything other than exactly "1"/"true":
//     Always returns { ok: true } — fail-open, matching today's prod
//     guarantee that a bare browser (no shell, no attest headers) is never
//     blocked. If attest headers WERE present but failed verification, a
//     `[attest] would-reject (enforce off): ...` line is logged so the
//     real verdict can be monitored before enforcement is ever flipped on.
//     A request with NO attest headers at all (every normal browser today)
//     logs nothing.
//
//   ATTEST_ENFORCE="1" or "true":
//     Returns the real verdict — `{ ok: false, reason: "unattested" }` or
//     `{ ok: false, reason: "outdated" }` on failure, which the mint/
//     heartbeat routes turn into a 403.
//
// !!! DO NOT set ATTEST_ENFORCE to "1"/"true" in any real environment until
// BOTH of the following ship:
//   (a) BOTH native shells (Electron desktop AND Android/Capacitor) are
//       built and signing requests, AND
//   (b) the S5 browser "open in the app" wall exists on the client.
// Today, an unattested plain-browser viewer would NOT see a friendly wall —
// it would hit the course player's generic mint-failure error. Flipping the
// flag before (a) and (b) land bricks every existing web viewer.
//
// See shell-architecture-grilled-decisions / shell-build-grilled-decisions
// for the full cutover plan (staged fail-open -> closed flip, SB1-SB6).

import { buildAttestMessage, verifyAttestSignature } from "./attest-hmac";

/**
 * Real verification result. `outdated` is a distinct reason from
 * `unattested` so the client can show a "please update the app" wall
 * instead of a generic rejection — see the `ATTEST_MIN_VERSION` check below.
 */
export type AttestResult =
  | { ok: true }
  | { ok: false; reason: "unattested" | "outdated" };

/** A signed request's timestamp must be within this many seconds of `Date.now()`. */
export const ATTEST_FRESHNESS_SECONDS = 60;

const HEADER_PLATFORM = "x-shell-platform";
const HEADER_VERSION = "x-shell-version";
const HEADER_TS = "x-shell-ts";
const HEADER_SIG = "x-shell-sig";

/**
 * Internal verdict carrying an extra human-readable `detail` for the
 * enforce-off would-reject log line. `attestPlaybackContext` strips
 * `detail` before returning the public `AttestResult`.
 */
type Verdict =
  | { ok: true }
  | { ok: false; reason: "unattested" | "outdated"; detail: string };

function reject(reason: "unattested" | "outdated", detail: string): Verdict {
  return { ok: false, reason, detail };
}

/**
 * Dotted-integer version compare. Missing segments are treated as 0 (e.g.
 * "1.0.10" > "1.0.9"). Returns true iff `version` fails the `minVersion`
 * wall: either it's numerically below it, or it doesn't match the expected
 * `\d+(\.\d+)*` shape at all. A malformed `version` always fails the wall;
 * a malformed `minVersion` config never walls anyone (treated as unset).
 */
function isBelowMinVersion(version: string, minVersion: string): boolean {
  const shape = /^\d+(\.\d+)*$/;
  if (!shape.test(version)) return true;
  if (!shape.test(minVersion)) return false;
  const a = version.split(".").map(Number);
  const b = minVersion.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av < bv;
  }
  return false;
}

/**
 * Compute the real attestation verdict for `request`, independent of
 * whether `ATTEST_ENFORCE` is on. Order matters: only a request whose
 * signature verifies can reach the `outdated` branch — an attacker must
 * never be able to forge an "outdated" verdict without a valid signature.
 */
function verify(
  request: Request,
  secret: string | undefined,
  minVersion: string | undefined,
): Verdict {
  const platform = request.headers.get(HEADER_PLATFORM);
  const version = request.headers.get(HEADER_VERSION);
  const tsHeader = request.headers.get(HEADER_TS);
  const sig = request.headers.get(HEADER_SIG);

  if (!platform || !version || !tsHeader || !sig) {
    return reject("unattested", "missing attest header(s)");
  }

  if (!secret) {
    return reject("unattested", "ATTEST_SHELL_SECRET not configured");
  }

  const timestamp = Number(tsHeader);
  const url = new URL(request.url);
  const message = buildAttestMessage({
    method: request.method,
    path: url.pathname,
    timestamp,
    platform,
    version,
  });

  if (!verifyAttestSignature(secret, message, sig)) {
    return reject("unattested", "invalid signature");
  }

  if (!/^\d+$/.test(tsHeader)) {
    return reject("unattested", "x-shell-ts is not an integer string");
  }

  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > ATTEST_FRESHNESS_SECONDS) {
    return reject(
      "unattested",
      `timestamp outside ±${ATTEST_FRESHNESS_SECONDS}s freshness window`,
    );
  }

  if (minVersion && isBelowMinVersion(version, minVersion)) {
    return reject(
      "outdated",
      `version ${version} below ATTEST_MIN_VERSION ${minVersion}`,
    );
  }

  return { ok: true };
}

/**
 * Verify shell request attestation for `/mint` and `/heartbeat`.
 *
 * Reads env INSIDE the function (never at module scope, per house rule) so
 * tests can stub it per-case and a running process picks up config changes
 * without a restart-time snapshot.
 */
export async function attestPlaybackContext(
  request: Request,
): Promise<AttestResult> {
  const enforceRaw = process.env.ATTEST_ENFORCE;
  // !!! See file header: do not set this to "1"/"true" until both native
  // shells ship AND the S5 "open in the app" browser wall exists.
  const enforce = enforceRaw === "1" || enforceRaw === "true";

  const verdict = verify(
    request,
    process.env.ATTEST_SHELL_SECRET,
    process.env.ATTEST_MIN_VERSION,
  );

  if (enforce) {
    return verdict.ok ? { ok: true } : { ok: false, reason: verdict.reason };
  }

  // Flag OFF: always fail open. If the request looked like an attestation
  // attempt (any of the 4 headers present) but would have been rejected,
  // warn for cutover monitoring. A request with none of the 4 headers
  // (every normal browser today) must log nothing.
  if (!verdict.ok) {
    const attestHeadersPresent =
      request.headers.get(HEADER_PLATFORM) !== null ||
      request.headers.get(HEADER_VERSION) !== null ||
      request.headers.get(HEADER_TS) !== null ||
      request.headers.get(HEADER_SIG) !== null;

    if (attestHeadersPresent) {
      console.warn(
        `[attest] would-reject (enforce off): ${verdict.reason} — ${verdict.detail}`,
      );
    }
  }

  return { ok: true };
}
