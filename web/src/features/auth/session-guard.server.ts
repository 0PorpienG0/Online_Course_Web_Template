import "server-only";

import { headers } from "next/headers";

import { auth } from "./auth";

// B3 — sessionGuard request wrapper. The entry gate for the player route and the
// heartbeat endpoint: resolves the Better Auth session from the request cookies
// and returns 401 when there is none (no cookie, or the row was revoked =
// deleted by a newer login, or it expired — Better Auth checks all three).
//
// The pure 401 policy lives in `validateSession` (session-guard.ts, unit-tested
// ★★★). Lane C's heartbeat re-uses that pure gate against a Prisma store once it
// already holds the session row; this wrapper is the cookie-based front door.

export type SessionGuardResult =
  | { ok: true; session: NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>["session"]; user: NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>["user"] }
  | { ok: false; status: 401 };

export async function sessionGuard(): Promise<SessionGuardResult> {
  const result = await auth.api.getSession({ headers: await headers() });
  if (!result) {
    return { ok: false, status: 401 };
  }
  return { ok: true, session: result.session, user: result.user };
}
