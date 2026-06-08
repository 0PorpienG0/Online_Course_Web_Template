// B3 — sessionGuard. The shared gate consumed by the player route and the
// heartbeat endpoint. It validates the session row backing a request and
// returns 401 when the token is missing, the row is gone (revoked = deleted by
// a newer login, see single-session.ts), or the row has expired.
//
// The decision is pure logic over an injected store so it tests offline. The
// Next request wrapper (sessionGuard, below) supplies the real token from the
// Better Auth cookie and a Prisma-backed store.

export interface SessionRow {
  id: string;
  userId: string;
  token: string;
  expiresAt: Date;
}

export interface SessionStore {
  findByToken(token: string): Promise<SessionRow | null>;
}

export type GuardResult =
  | { ok: true; session: SessionRow }
  | { ok: false; status: 401 };

/**
 * Validate a session token against the store. Returns the session when the row
 * exists and is unexpired, otherwise a 401 result. Expiry is non-strict: a row
 * whose `expiresAt` is exactly `now` is treated as expired.
 */
export async function validateSession(
  store: SessionStore,
  token: string | null | undefined,
  now: Date = new Date(),
): Promise<GuardResult> {
  if (!token) return { ok: false, status: 401 };

  const session = await store.findByToken(token);
  if (!session) return { ok: false, status: 401 };

  if (session.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, status: 401 };
  }

  return { ok: true, session };
}
