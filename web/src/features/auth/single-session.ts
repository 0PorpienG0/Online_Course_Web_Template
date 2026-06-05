// B2 — single active session per user. The schema has no `revoked` flag, so
// "revoke a prior session" means deleting the stale `session` row; sessionGuard
// then returns 401 because the row is gone (see session-guard.ts). This module
// is the pure rule — which rows to revoke — so it is unit-tested without a live
// DB. The Better Auth session-create hook (auth.ts) loads the user's session
// rows, calls this, and deletes the returned ids.

export interface SessionRecord {
  id: string;
  token: string;
}

/**
 * Given all of a user's session rows and the token of the session to keep (the
 * just-created login), return the ids of the stale sessions to revoke. The kept
 * session is never included. If the kept token is absent from the list, every
 * row is revoked (defensive: never leave two live sessions).
 */
export function sessionsToRevoke(
  sessions: readonly SessionRecord[],
  keepToken: string,
): string[] {
  return sessions.filter((s) => s.token !== keepToken).map((s) => s.id);
}
