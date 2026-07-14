// C3 — Heartbeat route: credits watch time and re-mints a Bunny CDN token.
//
// POST /api/video-protect/heartbeat
// Body: { lessonId: string, paused?: boolean, playbackToken?: string, claim?: boolean }
//
// `paused: true` marks the final beat fired when the video pauses. It credits
// the partial seconds since the last beat as usual, but resets lastBeatAt to
// null so the next (resume) beat credits 0 — the idle pause gap is never
// counted. See applyHeartbeat for the mechanics.
//
// `playbackToken` / `claim` drive the concurrency-cap-of-1 lease check (see
// lease-core.ts): `playbackToken` absent → probe beat, lease untouched;
// `claim: true` (onPlay only) → always wins, upserts the lease; `claim: false`
// (onVisible/interval/onPause/retry) → scoped renew, fails closed to
// taken_over if another device has since claimed the lease.
//
// Outcomes ordered 401-before-credit, credit-before-cap (CC-1):
//   401 { ok:false }                          — no/revoked session (no credit)
//   403 { ok:false, reason:"unattested"|"outdated" } — shell attestation seam;
//                                               enforced only when ATTEST_ENFORCE
//                                               is on (default off/fail-open —
//                                               see attest.ts)
//   400 { ok:false, reason:"bad_request" }    — missing/invalid lessonId
//   404 { ok:false, reason:"not_found" }      — lesson missing or no video
//   403 { ok:false, reason:"none"|"expired" } — enrollment gate (no "capped" here
//                                               — pre-cap is already 403 from authorize,
//                                               post-cap is 200 per contract)
//   200 { ok:false, reason:"taken_over" }     — another device claimed the
//                                               playback lease (concurrency-cap-
//                                               of-1); no credit, no mint (200 so
//                                               the client reads the body, not
//                                               misread as a network error)
//   200 { ok:false, reason:"capped" }         — already capped BEFORE this
//                                               beat (pre-authorize site; no
//                                               post-increment enrollment row
//                                               in scope there, so no
//                                               remainingSeconds field)
//   200 { ok:false, reason:"capped", remainingSeconds:0 } — just hit cap THIS
//                                               beat (post-increment site;
//                                               200 so client reads the body,
//                                               not misread as a network error)
//   500 { ok:false, reason:"misconfigured" }  — missing Bunny env vars
//   200 { ok:true, token, expires, remainingSeconds } — success, fresh token.
//                                               remainingSeconds is the
//                                               server-authoritative watch
//                                               budget left (null = uncapped)
//                                               — see watch-budget.ts.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { attestPlaybackContext } from "@/features/video-protect/attest";
import { authorizeLesson } from "@/features/video-protect/authorize-lesson";
import { isCoursePreviewer } from "@/features/admin/resolve-previewer.server";
import { applyHeartbeat } from "@/features/video-protect/heartbeat-core";
import { applyLease } from "@/features/video-protect/lease-core";
import {
  lessonStore,
  enrollmentStore,
  leaseStore,
  mintToken,
} from "@/features/video-protect/stores";
import { remainingSeconds } from "@/features/video-protect/watch-budget";
import { prisma } from "@/shared/db/client";

export async function POST(request: Request): Promise<Response> {
  // 1. Auth — BEFORE any crediting. A revoked session must not accrue watch time.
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
  let paused = false;
  let playbackToken: string | undefined;
  let claim = false;
  try {
    const body = await request.json();
    if (!body || typeof body.lessonId !== "string") {
      return Response.json(
        { ok: false, reason: "bad_request" },
        { status: 400 },
      );
    }
    lessonId = body.lessonId;
    paused = body.paused === true;
    // Absent playbackToken → probe beat; lease-core skips the lease entirely.
    playbackToken =
      typeof body.playbackToken === "string" ? body.playbackToken : undefined;
    claim = body.claim === true;
  } catch {
    return Response.json(
      { ok: false, reason: "bad_request" },
      { status: 400 },
    );
  }

  // 4. Authorize — resolves lesson → enrollment and checks access gate. The
  // previewer resolver (F3) lets a course owner/admin keep a preview session
  // alive on their own draft content; server-derived, only consulted when the
  // published gate fails.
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
    if (auth.reason === "capped") {
      // Already capped before this beat — no credit, no mint.
      // 200 so the client reads the JSON body (non-200 would look like a network error).
      return Response.json({ ok: false, reason: "capped" }, { status: 200 });
    }
    // "none" | "expired"
    return Response.json({ ok: false, reason: auth.reason }, { status: 403 });
  }

  // 5. Lease — concurrency-cap-of-1. Runs AFTER authorize (no lease work for an
  // unauthorized user) and BEFORE crediting (a taken_over beat must accrue zero
  // watch time and get no fresh token).
  const lease = await applyLease(
    leaseStore,
    guard.user.id,
    playbackToken,
    claim,
    new Date(),
  );
  if (!lease.ok) {
    // 200 so the client reads the JSON body (non-200 would look like a network
    // error) — mirrors the "capped" branch below. No credit, no mint.
    return Response.json(
      { ok: false, reason: "taken_over" },
      { status: 200 },
    );
  }

  // 6. Credit: fetch lastBeatAt (not included in EnrollmentRow from authorize).
  const row = await prisma.enrollment.findUnique({
    where: { id: auth.enrollment.id },
    select: { lastBeatAt: true },
  });

  const lastBeatAt = row?.lastBeatAt ?? null;

  const result = applyHeartbeat(
    {
      watchSecondsUsed: auth.enrollment.watchSecondsUsed,
      watchCapSeconds: auth.enrollment.watchCapSeconds,
      lastBeatAt,
    },
    new Date(),
    paused,
  );

  // The seconds this beat adds (already clamped by applyHeartbeat).
  const credited = result.watchSecondsUsed - auth.enrollment.watchSecondsUsed;

  // 7. Persist with an ATOMIC increment, not an absolute write. Concurrent beats
  // on the same enrollment (the multi-device sharing case the cap defends
  // against) would otherwise read the same total and clobber each other's
  // credit — under-counting watch time and weakening the cap. Decide "capped"
  // from the authoritative post-increment row, not the stale snapshot.
  const updated = await prisma.enrollment.update({
    where: { id: auth.enrollment.id },
    data: {
      watchSecondsUsed: { increment: credited },
      lastBeatAt: result.lastBeatAt,
    },
    select: { watchSecondsUsed: true, watchCapSeconds: true },
  });

  const capped =
    updated.watchCapSeconds !== null &&
    updated.watchSecondsUsed >= updated.watchCapSeconds;

  // Server-authoritative remaining watch-budget seconds (TC7): null cap ->
  // null, else cap - used, clamped at 0. Threaded through so the in-player
  // warning chip never has to reconstruct this from a client-side clock.
  const remaining = remainingSeconds(
    updated.watchSecondsUsed,
    updated.watchCapSeconds,
  );

  // 8. Decide: just hit cap this beat → capped at 200, else mint fresh token.
  if (capped) {
    // Credited but now capped — enforce by refusing the re-mint. Zero budget
    // left by definition, so remainingSeconds is always 0 here (not the
    // computed `remaining`, which is redundant but would also be 0).
    return Response.json(
      { ok: false, reason: "capped", remainingSeconds: 0 },
      { status: 200 },
    );
  }

  const mint = mintToken(auth.bunnyVideoId);
  if (!mint.ok) {
    return Response.json(
      { ok: false, reason: "misconfigured" },
      { status: 500 },
    );
  }

  return Response.json(
    { ok: true, token: mint.token, expires: mint.expires, remainingSeconds: remaining },
    { status: 200 },
  );
}
