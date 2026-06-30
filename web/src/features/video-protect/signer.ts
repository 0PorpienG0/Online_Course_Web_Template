// C1/C5 — Pure Bunny CDN directory-scoped token signer. No env reads, no
// Date.now() — caller supplies all inputs so this is fully deterministic and
// unit-testable offline.
//
// Algorithm: Bunny advanced token authentication (HMAC-SHA256).
// Source: https://docs.bunny.net/cdn/security/token-authentication/advanced
//         https://github.com/BunnyWay/BunnyCDN.TokenAuthentication (nodejs/token.js)
//
// Signing message = signaturePath + expires (as string) + signingData + userIp
//   signaturePath for a directory token = "/{videoId}/"
//   signingData   = "" (no extra query params for our simple re-mint use case)
//   userIp        = "" (not locked to an IP)
// So the message is simply: "/{videoId}/{expiresUnixSeconds}"
//
// digest = HMAC-SHA256(key=securityKey, message)  (NOT raw SHA256)
// token  = "HS256-" + base64url(digest)
//   base64url: standard base64 with "+" → "-", "/" → "_", trailing "=" stripped
//
// NOTE: The task brief described "raw SHA256(securityKey + signedPath + expires)".
// The official Bunny docs and reference implementation (nodejs/token.js) use
// HMAC-SHA256 with securityKey as the HMAC key and the path+expires string as
// the message, and prepend "HS256-". This implementation follows the official
// docs. Real-Bunny match is validated manually in the C1 spike / DP4 smoke
// (no Bunny creds in CI).

import { createHmac } from "node:crypto";

/**
 * Produce a Bunny CDN token scoped to an arbitrary path prefix.
 *
 * The token authorises every CDN request whose URL path starts with
 * `pathPrefix` until `expiresUnixSeconds`. The caller supplies the
 * fully-formed prefix — e.g. `"/vid123/"` for a whole-video directory token
 * or `"/vid123/seek/"` for a seek-thumbnail-only token. `signDirectoryToken`
 * is the directory-scoped special case that builds the prefix automatically.
 *
 * @param securityKey         Bunny pull-zone token-authentication security key.
 * @param pathPrefix          Fully-formed path prefix, e.g. `"/vid123/seek/"`.
 * @param expiresUnixSeconds  Absolute expiry as a Unix timestamp (seconds).
 * @returns                   `"HS256-<base64url>"` token string.
 */
export function signPathToken(
  securityKey: string,
  pathPrefix: string,
  expiresUnixSeconds: number,
): string {
  // Bunny message = signaturePath + expires + signingData + userIp
  // signingData and userIp are empty for our simple re-mint case.
  const message = pathPrefix + String(expiresUnixSeconds);

  const digest = createHmac("sha256", securityKey).update(message).digest();

  return (
    "HS256-" +
    digest
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "")
  );
}

/**
 * Produce a Bunny CDN directory-scoped token for the given video.
 *
 * The token authorises every request under `/{videoId}/` (playlist + all
 * segments) until `expiresUnixSeconds`. Caller builds the full CDN URL; this
 * function returns only the token string.
 *
 * Delegates to `signPathToken` with `pathPrefix = "/{videoId}/"`.
 *
 * @param securityKey      Bunny pull-zone token-authentication security key.
 * @param videoId          Bunny video/library ID used as the directory prefix.
 * @param expiresUnixSeconds  Absolute expiry as a Unix timestamp (seconds).
 * @returns                `"HS256-<base64url>"` token string.
 */
export function signDirectoryToken(
  securityKey: string,
  videoId: string,
  expiresUnixSeconds: number,
): string {
  return signPathToken(securityKey, `/${videoId}/`, expiresUnixSeconds);
}
