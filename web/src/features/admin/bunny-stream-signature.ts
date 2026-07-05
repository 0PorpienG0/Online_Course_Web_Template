// Pure Bunny Stream TUS resumable-upload signature. No env reads, no
// Date.now() — caller supplies all inputs so this is fully deterministic and
// unit-testable offline.
//
// Algorithm: Bunny Stream TUS "AuthorizationSignature" (plain SHA-256, NOT
// HMAC — do not confuse with the CDN token-authentication HMAC-SHA256 scheme
// used elsewhere in this codebase, e.g. `features/video-protect/signer.ts`).
// Source: https://docs.bunny.net/docs/stream-video-uploading#tus-resumable-uploads
//
// AuthorizationSignature = sha256(libraryId + apiKey + expiration + videoId)
//   - libraryId, apiKey, videoId are concatenated as-is (strings).
//   - expiration is a Unix timestamp (seconds) coerced to its string form.
//   - digest is hex-encoded.
//
// This signature (plus AuthorizationExpire=expiration, VideoId=videoId,
// LibraryId=libraryId) is sent as TUS upload-metadata headers when creating
// a resumable upload directly against Bunny's TUS endpoint.

import { createHash } from "node:crypto";

/**
 * Compute the Bunny Stream TUS upload `AuthorizationSignature`.
 *
 * @param libraryId   Bunny Stream video library ID.
 * @param apiKey      Bunny Stream library API key (the TUS/upload key, not
 *                    the account API key).
 * @param expiration  Absolute expiry as a Unix timestamp (seconds).
 * @param videoId     Bunny Stream video GUID the upload is authorized for.
 * @returns           64-character lowercase hex SHA-256 digest.
 */
export function signTusUpload(
  libraryId: string,
  apiKey: string,
  expiration: number,
  videoId: string,
): string {
  const message = libraryId + apiKey + String(expiration) + videoId;

  return createHash("sha256").update(message).digest("hex");
}
