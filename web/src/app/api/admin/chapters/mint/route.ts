// PR-A T4 — Chapter-authoring mint route: issues a fresh Bunny CDN directory
// token for the in-video Chapter-authoring player.
//
// POST /api/admin/chapters/mint
// Body: { lessonId: string }
//
// Gated by COURSE OWNERSHIP (authorizeAdminAction({action:"manageCourse"})),
// NOT enrollment — this is an admin/teacher authoring surface, not the
// student watch page.
//
// ER3 (LOCKED, do not "fix"): this route deliberately does NOT call
// attestPlaybackContext, unlike /api/video-protect/mint. Rationale: the
// attest seam exists to gate the native-shell student playback surface; this
// endpoint is reached from an ordinary teacher's browser session in the
// admin authoring UI. Keeping the attest gate here would 403 every
// browser-based teacher the instant ATTEST_ENFORCE flips to "1" — sessionGuard
// + manageCourse ownership authz is the only gate, and stays that way even
// when ATTEST_ENFORCE="1".
//
// Response matrix:
//   401 { ok:false }                          — no/revoked session
//   400 { ok:false, reason:"bad_request" }    — missing/invalid lessonId
//   404 { ok:false, reason:"not_found" }      — node missing or not a lesson
//   403 { ok:false, reason:"not_staff"|"not_owner"|"admin_only" } — ownership gate
//   409 { ok:false, reason:"video_not_ready" }— no bunnyVideoId or not "finished"
//   500 { ok:false, reason:"misconfigured" }  — missing Bunny env vars
//   200 { token, expires, hlsUrl[, thumbToken, thumbExpires] } — success

import { sessionGuard } from "@/features/auth/session-guard.server";
import { authorizeAdminAction } from "@/features/admin/capabilities";
import { roleStore, courseStore, nodeStore } from "@/features/admin/stores";
import { mintToken, mintThumbToken } from "@/features/video-protect/stores";

export async function POST(request: Request): Promise<Response> {
  // 1. Auth — must come first. NO attest step (ER3, see header comment).
  const guard = await sessionGuard();
  if (!guard.ok) {
    return Response.json({ ok: false }, { status: 401 });
  }

  // 2. Parse body.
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

  // 3. Resolve caller role + the lesson's video ref.
  const [role, lesson] = await Promise.all([
    roleStore.getUserRole(guard.user.id),
    nodeStore.getVideoRef(lessonId),
  ]);

  if (!lesson || lesson.type !== "lesson") {
    return Response.json({ ok: false, reason: "not_found" }, { status: 404 });
  }

  // 4. Authorize — course ownership (manageCourse), not enrollment.
  const ownsCourse = await courseStore.isCourseTaughtBy(
    lesson.courseId,
    guard.user.id,
  );
  const gate = authorizeAdminAction({
    action: "manageCourse",
    role,
    ownsCourse,
  });
  if (!gate.ok) {
    return Response.json({ ok: false, reason: gate.reason }, { status: 403 });
  }

  // 5. Readiness gate — the video must be attached and finished transcoding.
  if (!lesson.bunnyVideoId || lesson.bunnyStatus !== "finished") {
    return Response.json(
      { ok: false, reason: "video_not_ready" },
      { status: 409 },
    );
  }

  // 6. Mint stream token — reads env inside the handler, never at module scope.
  const mint = mintToken(lesson.bunnyVideoId);
  if (!mint.ok) {
    return Response.json(
      { ok: false, reason: "misconfigured" },
      { status: 500 },
    );
  }

  // 7. Mint the seek-scoped thumbnail token, fail-soft (same pattern as the
  // student /api/video-protect/mint route): omit rather than fail the whole
  // mint if it can't be produced.
  const thumb = mintThumbToken(lesson.bunnyVideoId);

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
