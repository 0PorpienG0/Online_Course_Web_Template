// F9 — Bunny Storage HTTP module (server-only).
//
// Thin wrapper over Bunny's Edge Storage (Storage Zone) REST API used by the
// admin course-thumbnail upload flow. Mirrors bunny-stream.ts's conventions:
// each exported function reads its env vars INSIDE the function body (never
// at module scope) so a missing var can never crash import/build, and the
// AccessKey never leaves the server — the browser only ever talks to our own
// route handler (bunny-storage.ts is imported exclusively from server code).

import "server-only";

import {
  joinPullZoneUrl,
  thumbnailObjectKey,
  validateThumbnail,
} from "./bunny-storage-core";

export type BunnyStorageConfigError = { ok: false; reason: "misconfigured" };
export type BunnyStorageValidationError =
  | { ok: false; reason: "unsupported_type" }
  | { ok: false; reason: "too_large" };
export type BunnyStorageHttpError = { ok: false; reason: "bunny_error"; status?: number };

export type UploadThumbnailResult =
  | { ok: true; url: string }
  | BunnyStorageConfigError
  | BunnyStorageValidationError
  | BunnyStorageHttpError;

/** Read the Bunny Storage env vars; null if ANY of the four is missing/empty
 * (fail-open — the caller falls back to the raw-URL paste field). */
function readBunnyStorageEnv():
  | { zone: string; regionHost: string; accessKey: string; pullZoneBaseUrl: string }
  | null {
  const zone = process.env.BUNNY_STORAGE_ZONE;
  const regionHost = process.env.BUNNY_STORAGE_REGION_HOST;
  const accessKey = process.env.BUNNY_STORAGE_ACCESS_KEY;
  const pullZoneBaseUrl = process.env.BUNNY_STORAGE_PULL_ZONE_URL;
  if (!zone || !regionHost || !accessKey || !pullZoneBaseUrl) {
    return null;
  }
  return { zone, regionHost, accessKey, pullZoneBaseUrl };
}

/**
 * True when every Bunny Storage env var is set. Used by the admin course-
 * editor page (server component) to decide whether to render the file
 * uploader or fall back to the raw thumbnail-URL paste field, so the
 * decision is made once, server-side, rather than discovered by the client
 * hitting a 501 on first upload attempt.
 */
export function isBunnyStorageConfigured(): boolean {
  return readBunnyStorageEnv() !== null;
}

/**
 * Upload a course thumbnail to the configured Bunny Storage Zone and return
 * its public pull-zone URL. `bytes` is the raw file payload (an ArrayBuffer/
 * Uint8Array/Buffer read from the incoming multipart/form-data on the
 * server) — never anything that could carry the AccessKey back to the
 * browser.
 */
export async function uploadThumbnail(input: {
  courseId: string;
  contentType: string;
  size: number;
  bytes: ArrayBuffer | Uint8Array | Buffer;
}): Promise<UploadThumbnailResult> {
  const env = readBunnyStorageEnv();
  if (!env) {
    return { ok: false, reason: "misconfigured" };
  }

  const validation = validateThumbnail({ type: input.contentType, size: input.size });
  if (!validation.ok) {
    return validation;
  }

  const key = thumbnailObjectKey(input.courseId, validation.ext, Date.now());

  try {
    const response = await fetch(`https://${env.regionHost}/${env.zone}/${key}`, {
      method: "PUT",
      headers: {
        AccessKey: env.accessKey,
        "Content-Type": input.contentType,
      },
      // `Uint8Array<ArrayBufferLike>` doesn't structurally satisfy this repo's
      // lib.dom `BodyInit` in every generic form (a known TS/lib.dom typing
      // gap, not a real runtime mismatch — fetch accepts any ArrayBufferView
      // fine) — narrow via BodyInit here rather than widen the exported
      // input type.
      body: input.bytes as BodyInit,
    });

    if (!response.ok) {
      return { ok: false, reason: "bunny_error", status: response.status };
    }

    return { ok: true, url: joinPullZoneUrl(env.pullZoneBaseUrl, key) };
  } catch {
    return { ok: false, reason: "bunny_error" };
  }
}
