// C2/C3 — Prisma-backed stores for Lane C route handlers.
//
// Provides LessonStore and EnrollmentStore implementations wired to the shared
// Prisma client, projecting exactly the row shapes required by authorize-lesson
// and getActiveEnrollment. Mirrors the enrollment store pattern in the watch
// page (src/app/watch/[lessonId]/page.tsx).
//
// Also exports mintToken — the shared env-read + sign + URL-build step consumed
// by both /mint and /heartbeat so the env reads and signing logic live in exactly
// one place.

import "server-only";

import { prisma } from "@/shared/db/client";
import type { LessonStore, LessonRow } from "./authorize-lesson";
import type { EnrollmentStore } from "@/shared/auth/enrollment-guard";
import type { LeaseStore } from "./lease-core";
import { signDirectoryToken, signPathToken } from "./signer";
import { TOKEN_TTL_SECONDS, THUMB_TOKEN_TTL_SECONDS } from "./constants";

// ---------------------------------------------------------------------------
// Prisma-backed LessonStore
// ---------------------------------------------------------------------------

export const lessonStore: LessonStore = {
  async findLessonById(lessonId: string): Promise<LessonRow | null> {
    const node = await prisma.contentNode.findUnique({
      where: { id: lessonId },
      select: {
        id: true,
        type: true,
        courseId: true,
        bunnyVideoId: true,
        published: true,
        course: { select: { published: true } },
      },
    });

    if (node === null) {
      return null;
    }

    const { course, ...rest } = node;
    return { ...rest, coursePublished: course.published } as LessonRow;
  },
};

// ---------------------------------------------------------------------------
// Prisma-backed EnrollmentStore
// ---------------------------------------------------------------------------

export const enrollmentStore: EnrollmentStore = {
  findByUserAndCourse(userId: string, courseId: string) {
    return prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: {
        id: true,
        userId: true,
        courseId: true,
        watchSecondsUsed: true,
        watchCapSeconds: true,
        expiresAt: true,
      },
    });
  },
};

// ---------------------------------------------------------------------------
// Prisma-backed LeaseStore — concurrency-cap-of-1 (see lease-core.ts)
// ---------------------------------------------------------------------------
//
// Each method is a SINGLE atomic prisma statement — never findUnique-then-write
// (that would race two concurrent claims/renews). See lease-core.ts header for
// the claim-always-wins and fail-closed-on-missing-lease rules this backs.

// Widened beyond `LeaseStore` (claim/renew only) to also expose `release` —
// the force-release admin action's dependency (see LeaseReleaseStore in
// src/features/admin/types.ts, which this object structurally satisfies).
// `LeaseStore` itself is untouched; this is additive so `leaseStore` still
// type-checks everywhere it's injected as a plain `LeaseStore`.
export const leaseStore: LeaseStore & { release(userId: string): Promise<void> } = {
  async claim(userId: string, playbackToken: string, now: Date): Promise<void> {
    await prisma.playbackLease.upsert({
      where: { userId },
      create: { userId, playbackToken, lastSeenAt: now },
      update: { playbackToken, lastSeenAt: now },
    });
  },

  async renew(userId: string, playbackToken: string, now: Date): Promise<number> {
    const result = await prisma.playbackLease.updateMany({
      where: { userId, playbackToken },
      data: { lastSeenAt: now },
    });
    return result.count;
  },

  /** Force-release: delete the single PlaybackLease row for a user (idempotent). */
  async release(userId: string): Promise<void> {
    await prisma.playbackLease.deleteMany({ where: { userId } });
  },
};

// ---------------------------------------------------------------------------
// Mint helper — shared between /mint and /heartbeat
// ---------------------------------------------------------------------------

export interface MintResult {
  ok: true;
  token: string;
  expires: number;
  hlsUrl: string;
}

export interface MintConfigError {
  ok: false;
  reason: "misconfigured";
}

/**
 * Read Bunny env vars, sign a directory token, and build the HLS URL.
 * Called inside both route handlers — never at module top so a missing env
 * var never crashes the import/build.
 */
export function mintToken(bunnyVideoId: string): MintResult | MintConfigError {
  const key = process.env.BUNNY_TOKEN_AUTH_KEY;
  const cdnHost = process.env.BUNNY_STREAM_CDN_HOSTNAME;

  if (!key || !cdnHost) {
    return { ok: false, reason: "misconfigured" };
  }

  const expires = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  const token = signDirectoryToken(key, bunnyVideoId, expires);
  const hlsUrl = `https://${cdnHost}/${bunnyVideoId}/playlist.m3u8`;

  return { ok: true, token, expires, hlsUrl };
}

// ---------------------------------------------------------------------------
// Thumb-token helper — seek-sprite-sheet token, minted once per /mint call
// ---------------------------------------------------------------------------

export interface MintThumbResult {
  ok: true;
  thumbToken: string;
  thumbExpires: number;
}

/**
 * Mint a long-lived, SEEK-SCOPED Bunny token for the seek-preview sprite sheets.
 *
 * Scope: the token authorises only `/{videoId}/seek/...` (NOT the whole video
 * directory), so a long TTL here never weakens stream protection. Minted ONCE at
 * /mint and never rotated (unlike `mintToken`), giving the sprite sheets a stable
 * URL the browser HTTP cache can key on. Reads env inside the function (never at
 * module scope) so a missing var can't crash import/build — mirrors `mintToken`.
 *
 * Only the token-auth key is needed: the thumbnail host is derived client-side
 * from the HLS URL, and the path-prefix grant is host-independent.
 */
export function mintThumbToken(
  bunnyVideoId: string,
): MintThumbResult | MintConfigError {
  const key = process.env.BUNNY_TOKEN_AUTH_KEY;
  if (!key) {
    return { ok: false, reason: "misconfigured" };
  }
  const thumbExpires = Math.floor(Date.now() / 1000) + THUMB_TOKEN_TTL_SECONDS;
  const thumbToken = signPathToken(key, `/${bunnyVideoId}/seek/`, thumbExpires);
  return { ok: true, thumbToken, thumbExpires };
}
