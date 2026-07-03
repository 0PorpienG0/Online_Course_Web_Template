/**
 * Shell-side HMAC attestation signing (S1 / D2).
 *
 * This module intentionally DUPLICATES the server's attest-hmac.ts logic
 * rather than importing a shared package — the two sides ship from separate
 * repos/build pipelines. The golden vector in attest-sign.test.ts is the
 * cross-side anti-drift pin: if this file's output ever disagrees with the
 * server's, that test fails first. Do not "simplify" the message format
 * without updating the server in lockstep.
 *
 * NOTE: only the message format and signature OUTPUT are contractually
 * identical to the server (that's what the golden vector pins). The function
 * SIGNATURES here differ from attest-hmac.ts on purpose: this side uses
 * signAttestMessage(message, secret) / verifyAttestSignature(message, sig,
 * secret), whereas the server takes the secret first. Do NOT copy a call site
 * verbatim between the two modules — the arg order is swapped.
 */
import { createHmac, timingSafeEqual } from "crypto";

export interface AttestMessageParams {
  method: string;
  path: string;
  timestamp: number | string;
  platform: string;
  version: string;
}

/**
 * Builds the exact signed message string:
 *   `${METHOD}\n${path}\n${timestamp}\n${platform}\n${version}`
 * Method is uppercased; timestamp is coerced to an integer string.
 */
export function buildAttestMessage(params: AttestMessageParams): string {
  const method = params.method.toUpperCase();
  const timestamp = String(Math.trunc(Number(params.timestamp)));
  return [method, params.path, timestamp, params.platform, params.version].join(
    "\n"
  );
}

/** HMAC-SHA256 of `message` with `secret`, as lowercase hex. */
export function signAttestMessage(message: string, secret: string): string {
  return createHmac("sha256", secret).update(message).digest("hex");
}

/**
 * Recomputes the HMAC for `message` and compares it to `signature` using a
 * timing-safe comparison. Never throws on malformed/wrong-length input —
 * a length mismatch is just treated as "not equal".
 */
export function verifyAttestSignature(
  message: string,
  signature: string,
  secret: string
): boolean {
  const expected = signAttestMessage(message, secret);
  const expectedBuf = Buffer.from(expected, "hex");
  const actualBuf = Buffer.from(signature, "hex");
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

export interface AttestHeadersParams {
  method: string;
  path: string;
  secret: string;
  platform: string;
  version: string;
  /** Defaults to the current unix time (seconds) if omitted. */
  timestamp?: number;
}

export interface AttestHeaders {
  "x-shell-platform": string;
  "x-shell-version": string;
  "x-shell-ts": string;
  "x-shell-sig": string;
}

/**
 * Convenience for the Electron main-process request interceptor: builds the
 * message, signs it, and returns the four `x-shell-*` headers to inject.
 */
export function buildAttestHeaders(params: AttestHeadersParams): AttestHeaders {
  const timestamp = params.timestamp ?? Math.floor(Date.now() / 1000);
  const message = buildAttestMessage({
    method: params.method,
    path: params.path,
    timestamp,
    platform: params.platform,
    version: params.version,
  });
  const signature = signAttestMessage(message, params.secret);
  return {
    "x-shell-platform": params.platform,
    "x-shell-version": params.version,
    "x-shell-ts": String(Math.trunc(timestamp)),
    "x-shell-sig": signature,
  };
}
