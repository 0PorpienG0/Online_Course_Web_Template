// T3 — Bunny Stream HTTP module (server-only).
//
// Thin wrapper over the Bunny Stream video-library REST API used by the admin
// course-video upload flow. Each exported function reads its env vars INSIDE
// the function body (never at module scope) so a missing var can never crash
// import/build — mirrors the convention in features/video-protect/stores.ts
// (mintToken/mintThumbToken).
//
// Signing for TUS resumable uploads is a SEPARATE pure module
// (bunny-stream-signature.ts) composed by the caller in T5 — this module only
// talks to Bunny's management API (create/status/delete), not the upload
// itself.

import "server-only";

import { signTusUpload } from "./bunny-stream-signature";

const BUNNY_STREAM_API_HOST = "https://video.bunnycdn.com";

// Uploads can take many minutes (large files, slow connections) — give the
// signed TUS upload window an hour of headroom rather than tying it to the
// short-lived playback-token TTLs elsewhere in this feature.
const UPLOAD_TTL_SECONDS = 3600;

/** Normalized, UI-facing status — collapses Bunny's numeric codes into 4 states. */
export type BunnyVideoStatus = "uploading" | "processing" | "finished" | "errored";

/**
 * Map Bunny's numeric video `status` field to a normalized BunnyVideoStatus.
 * Pure and unit-testable in isolation.
 *
 * Bunny codes: 0 Created, 1 Uploaded, 2 Processing, 3 Transcoding, 4 Finished,
 * 5 Error, 6 UploadFailed, 7 JitSegmenting, 8 JitPlaylistsCreated.
 * Any unrecognized code maps to "processing" — a safe non-terminal default
 * (never silently reports "finished" or "errored" for an unknown code).
 */
export function mapBunnyStatus(code: number): BunnyVideoStatus {
  switch (code) {
    case 0:
    case 1:
      return "uploading";
    case 4:
      return "finished";
    case 5:
    case 6:
      return "errored";
    case 2:
    case 3:
    case 7:
    case 8:
      return "processing";
    default:
      return "processing";
  }
}

export type BunnyConfigError = { ok: false; reason: "misconfigured" };
export type BunnyHttpError = { ok: false; reason: "bunny_error"; status?: number };
export type BunnyError = BunnyConfigError | BunnyHttpError;

export type CreateVideoResult = { ok: true; guid: string } | BunnyError;

export type GetVideoStatusResult =
  | { ok: true; status: BunnyVideoStatus; durationSeconds: number | null }
  | BunnyError;

export type DeleteVideoResult = { ok: true } | BunnyError;

/** Read the Bunny Stream library env vars; null if either is missing/empty. */
function readBunnyEnv(): { libraryId: string; apiKey: string } | null {
  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID;
  const apiKey = process.env.BUNNY_STREAM_API_KEY;
  if (!libraryId || !apiKey) {
    return null;
  }
  return { libraryId, apiKey };
}

function videosBaseUrl(libraryId: string): string {
  return `${BUNNY_STREAM_API_HOST}/library/${libraryId}/videos`;
}

/** Create a new Bunny Stream video placeholder; returns its GUID. */
export async function createVideo(title: string): Promise<CreateVideoResult> {
  const env = readBunnyEnv();
  if (!env) {
    return { ok: false, reason: "misconfigured" };
  }

  try {
    const response = await fetch(videosBaseUrl(env.libraryId), {
      method: "POST",
      headers: {
        AccessKey: env.apiKey,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title }),
    });

    if (!response.ok) {
      return { ok: false, reason: "bunny_error", status: response.status };
    }

    const data = (await response.json()) as { guid: string };
    return { ok: true, guid: data.guid };
  } catch {
    return { ok: false, reason: "bunny_error" };
  }
}

/** Fetch the current status + duration of a Bunny Stream video. */
export async function getVideoStatus(guid: string): Promise<GetVideoStatusResult> {
  const env = readBunnyEnv();
  if (!env) {
    return { ok: false, reason: "misconfigured" };
  }

  try {
    const response = await fetch(`${videosBaseUrl(env.libraryId)}/${guid}`, {
      method: "GET",
      headers: {
        AccessKey: env.apiKey,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      return { ok: false, reason: "bunny_error", status: response.status };
    }

    const data = (await response.json()) as { status: number; length?: number };
    const durationSeconds =
      typeof data.length === "number" && data.length > 0 ? data.length : null;

    return { ok: true, status: mapBunnyStatus(data.status), durationSeconds };
  } catch {
    return { ok: false, reason: "bunny_error" };
  }
}

/** Delete a Bunny Stream video (used on abandon/cleanup paths). */
export async function deleteVideo(guid: string): Promise<DeleteVideoResult> {
  const env = readBunnyEnv();
  if (!env) {
    return { ok: false, reason: "misconfigured" };
  }

  try {
    const response = await fetch(`${videosBaseUrl(env.libraryId)}/${guid}`, {
      method: "DELETE",
      headers: {
        AccessKey: env.apiKey,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      return { ok: false, reason: "bunny_error", status: response.status };
    }

    return { ok: true };
  } catch {
    return { ok: false, reason: "bunny_error" };
  }
}

export type MintTusUploadResult =
  | {
      ok: true;
      endpoint: string;
      libraryId: string;
      guid: string;
      signature: string;
      expiration: number;
    }
  | BunnyConfigError;

/**
 * Sign a Bunny Stream TUS resumable-upload authorization for a given video
 * GUID. Returns everything the browser's TUS client sends as upload metadata
 * (AuthorizationSignature/AuthorizationExpire/LibraryId/VideoId) — the
 * account API key itself never leaves the server.
 */
export function mintTusUpload(guid: string): MintTusUploadResult {
  const env = readBunnyEnv();
  if (!env) {
    return { ok: false, reason: "misconfigured" };
  }

  const expiration = Math.floor(Date.now() / 1000) + UPLOAD_TTL_SECONDS;
  const signature = signTusUpload(env.libraryId, env.apiKey, expiration, guid);

  return {
    ok: true,
    endpoint: "https://video.bunnycdn.com/tusupload",
    libraryId: env.libraryId,
    guid,
    signature,
    expiration,
  };
}
