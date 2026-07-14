// C2 — Mint route: issues a fresh Bunny CDN directory token for a lesson.
//
// POST /api/video-protect/mint
// Body: { lessonId: string }
//
// Response matrix:
//   401 { ok:false }                        — no/revoked session
//   403 { ok:false, reason:"unattested"|"outdated" } — shell attestation seam;
//                                             enforced only when ATTEST_ENFORCE
//                                             is on (default off/fail-open —
//                                             see attest.ts)
//   400 { ok:false, reason:"bad_request" }  — missing/invalid lessonId
//   404 { ok:false, reason:"not_found" }    — lesson missing, wrong type, no bunnyVideoId
//   403 { ok:false, reason:"none"|"expired"|"capped" } — enrollment gate
//   500 { ok:false, reason:"misconfigured" }— missing Bunny env vars
//   200 { token, expires, hlsUrl[, thumbToken, thumbExpires] } — success

import { sessionGuard } from "@/features/auth/session-guard.server";
import { attestPlaybackContext } from "@/features/video-protect/attest";
import { authorizeLesson } from "@/features/video-protect/authorize-lesson";
import { isCoursePreviewer } from "@/features/admin/resolve-previewer.server";
import {
  lessonStore,
  enrollmentStore,
  mintToken,
  mintThumbToken,
} from "@/features/video-protect/stores";

export async function POST(request: Request): Promise<Response> {
  // 1. Auth — must come first.
  const guard = await sessionGuard();
  if (!guard.ok) {
    return Response.json({ ok: false }, { status: 401 });
  }

  // 2. Attest — real HMAC verification (see attest.ts), but only enforced
  // when ATTEST_ENFORCE is on (default off/fail-open — no native shells in
  // prod yet).
  const attest = await attestPlaybackContext(request);
  if (!attest.ok) {
    return Response.json(
      { ok: false, reason: attest.reason },
      { status: 403 },
    );
  }

  // 3. Parse body.
  let lessonId: string;
  try {
    const body = await request.json();
    if (!body || typeof body.lessonId !== "string") {
      return Response.json(
        { ok: false, reason: "bad_request" },
        { status: 400 },
      );
    }
    lessonId = body.lessonId;
  } catch {
    return Response.json(
      { ok: false, reason: "bad_request" },
      { status: 400 },
    );
  }

  // 4. Authorize. The previewer resolver (F3) lets a course owner/admin mint a
  // token for their own draft content; it's server-derived (session user id +
  // fresh role/ownership) and only consulted when the published gate fails.
  const auth = await authorizeLesson(
    lessonStore,
    enrollmentStore,
    guard.user.id,
    lessonId,
    undefined,
    isCoursePreviewer,
  );

  if (!auth.ok) {
    if (auth.reason === "not_found") {
      return Response.json({ ok: false, reason: "not_found" }, { status: 404 });
    }
    // "none" | "expired" | "capped"
    return Response.json({ ok: false, reason: auth.reason }, { status: 403 });
  }

  // 5. Mint stream token — reads env inside the handler, never at module scope.
  const mint = mintToken(auth.bunnyVideoId);
  if (!mint.ok) {
    return Response.json(
      { ok: false, reason: "misconfigured" },
      { status: 500 },
    );
  }

  // 6. Mint the long-lived, seek-scoped thumbnail token (D1/D2). Fail-soft: if
  // it can't be minted, omit it from the response rather than failing the whole
  // mint — the client falls back to the rotating stream token (old behavior).
  const thumb = mintThumbToken(auth.bunnyVideoId);

  const body: {
    token: string;
    expires: number;
    hlsUrl: string;
    thumbToken?: string;
    thumbExpires?: number;
  } = { token: mint.token, expires: mint.expires, hlsUrl: mint.hlsUrl };

  if (thumb.ok) {
    body.thumbToken = thumb.thumbToken;
    body.thumbExpires = thumb.thumbExpires;
  }

  return Response.json(body, { status: 200 });
}
