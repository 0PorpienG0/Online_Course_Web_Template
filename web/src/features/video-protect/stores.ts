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
import { signDirectoryToken } from "./signer";
import { TOKEN_TTL_SECONDS } from "./constants";

// ---------------------------------------------------------------------------
// Prisma-backed LessonStore
// ---------------------------------------------------------------------------

export const lessonStore: LessonStore = {
  findLessonById(lessonId: string): Promise<LessonRow | null> {
    return prisma.contentNode.findUnique({
      where: { id: lessonId },
      select: {
        id: true,
        type: true,
        courseId: true,
        bunnyVideoId: true,
      },
    }) as Promise<LessonRow | null>;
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
