import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { auth } from "./auth";
import { shouldForcePasswordChange } from "./must-change-password";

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

// requireSession — the app-router entry gate. Every gated layout and page
// calls this instead of re-narrowing sessionGuard's discriminated union by
// hand: no session redirects straight to bare "/login" (returnTo is dropped
// app-wide, this is a fully-closed app with no deep-link-back requirement),
// and an ok session comes back already narrowed to { user, session }.
// Wrapped in React's `cache()` so a layout and the page it renders can both
// call requireSession() in the same request and share one session lookup
// instead of hitting auth.api.getSession() twice.
async function loadSession() {
  const guard = await sessionGuard();
  if (!guard.ok) {
    redirect("/login");
  }
  // D4 — a flagged (temp-password) user is bounced to the forced
  // change-password route before reaching any other requireSession-gated
  // page. That route calls raw sessionGuard(), not requireSession(), so this
  // redirect never loops.
  if (shouldForcePasswordChange(guard.user as { mustChangePassword?: boolean | null })) {
    redirect("/must-change-password");
  }
  return { user: guard.user, session: guard.session };
}

export const requireSession = cache(loadSession);
