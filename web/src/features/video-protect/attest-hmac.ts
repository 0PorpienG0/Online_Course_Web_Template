// S1/D2 — Shared HMAC primitive for native-shell request attestation.
//
// A native Electron shell signs requests to `/api/video-protect/mint` and
// `/api/video-protect/heartbeat`; the server verifies the signature before
// treating the request as coming from an attested shell (see `attest.ts`,
// which consumes this module — enforcement gated by `ATTEST_ENFORCE`).
//
// Per locked decision D2, this exact ~10-line algorithm is NOT shared via a
// package — it is duplicated verbatim in `shells/desktop/` on the Electron
// side. The anti-drift mechanism is a golden-vector test: the same fixed
// inputs must produce the same signature on both sides. If either side's
// implementation drifts, its own golden-vector test fails. See
// `attest-hmac.test.ts` for the pinned vector and the drift-detection
// contract.
//
// PURE module: no `process.env` reads, no `Date.now()` — every input
// (secret, method, path, timestamp, platform, version) is supplied by the
// caller so this is fully deterministic and unit-testable offline.
//
// Algorithm:
//   message = `${method.toUpperCase()}\n${path}\n${timestamp}\n${platform}\n${version}`
//   signature = HMAC-SHA256(key=secret, message), lowercase hex
// Verification is a timing-safe comparison (`crypto.timingSafeEqual`) that
// never throws — malformed signatures (wrong length, non-hex, empty) are
// treated as "does not verify" rather than propagating an exception.

import { createHmac, timingSafeEqual } from "node:crypto";

/** Inputs that make up an attested request's canonical signing message. */
export type AttestMessageInput = {
  /** HTTP method, e.g. `"POST"`. Case-insensitive — always uppercased. */
  method: string;
  /** URL pathname only, e.g. `"/api/video-protect/mint"` — no host, no query. */
  path: string;
  /** Unix timestamp in seconds (integer), captured by the caller. */
  timestamp: number;
  /** Shell platform identifier, e.g. `"electron"`. */
  platform: string;
  /** Shell app version, e.g. `"1.0.0"`. */
  version: string;
};

/**
 * Build the canonical, newline-joined message that gets signed/verified for
 * shell request attestation.
 *
 * Format: `${METHOD}\n${path}\n${timestamp}\n${platform}\n${version}`.
 * This exact shape is the D2 cross-side contract — the Electron shell's
 * duplicated implementation must produce byte-identical output for the same
 * inputs.
 *
 * @param input  The fields that make up the attested request.
 * @returns      The canonical message string to sign or verify.
 */
export function buildAttestMessage(input: AttestMessageInput): string {
  const { method, path, timestamp, platform, version } = input;
  return `${method.toUpperCase()}\n${path}\n${timestamp}\n${platform}\n${version}`;
}

/**
 * Sign a canonical attest message with HMAC-SHA256.
 *
 * @param secret   Shared shell-attestation secret.
 * @param message  Canonical message, typically from `buildAttestMessage`.
 * @returns        Lowercase hex-encoded HMAC-SHA256 digest.
 */
export function signAttestMessage(secret: string, message: string): string {
  return createHmac("sha256", secret).update(message).digest("hex");
}

/**
 * Verify a hex-encoded HMAC-SHA256 signature against a canonical message,
 * using a timing-safe comparison.
 *
 * Never throws: malformed input (wrong length, non-hex characters, empty
 * string) is treated as a verification failure and returns `false` rather
 * than propagating an exception. Hex comparison is case-insensitive.
 *
 * @param secret        Shared shell-attestation secret.
 * @param message       Canonical message, typically from `buildAttestMessage`.
 * @param signatureHex  Hex-encoded signature to verify, as supplied by the caller.
 * @returns             `true` iff the signature matches; `false` otherwise.
 */
export function verifyAttestSignature(
  secret: string,
  message: string,
  signatureHex: string,
): boolean {
  const expectedHex = signAttestMessage(secret, message);

  // Reject non-hex or wrong-length input before touching Buffer/timingSafeEqual,
  // which throws on mismatched lengths and would otherwise blow up on garbage.
  if (!/^[0-9a-fA-F]+$/.test(signatureHex)) return false;
  if (signatureHex.length !== expectedHex.length) return false;

  const expected = Buffer.from(expectedHex, "hex");
  const actual = Buffer.from(signatureHex, "hex");
  if (expected.length !== actual.length) return false;

  return timingSafeEqual(expected, actual);
}
