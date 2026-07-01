// Auth rework — concurrency-cap-of-1 lease decision. Enforces "only one active
// playhead per user" by tracking which playbackToken currently holds the
// single PlaybackLease row for a user (userId is the PK — one lease per user,
// not per device). The route handler is a thin adapter; all decision logic
// lives here, mirroring the authorizeLesson store-interface DI pattern (fake
// stores in tests, a prisma-backed store wired in stores.ts for the route).
//
// Three beat shapes, one function:
//
//   1. Token ABSENT           → probe/access-check beat. The lease is not
//                                touched at all — no upsert, no updateMany.
//                                Always "ok, proceed".
//
//   2. claim: true (onPlay)   → UPSERT. A claim ALWAYS WINS: it unconditionally
//                                overwrites playbackToken (create-or-steal the
//                                lease for this token), regardless of who held
//                                it before. A claim can never return taken_over.
//                                Single atomic `upsert` — never findUnique-then-
//                                write (that would race two concurrent claims).
//
//   3. claim: false (renew)   → UPDATE-MANY scoped to { userId, playbackToken }.
//      (onVisible / interval /   This is the routine "am I still the holder?"
//       onPause / retry beats)   beat. If another device has since claimed the
//                                lease (or the row is simply missing), the WHERE
//                                clause matches zero rows → count === 0 → the
//                                caller has been TAKEN OVER. This is the
//                                fail-closed path: a missing/mismatched lease
//                                is treated as "not mine" rather than "not my
//                                problem", so a device can never coast on stale
//                                state. count > 0 → still the holder → proceed.
//
// Single round-trip per beat, no read-then-write races: upsert and updateMany
// are each one atomic statement.

export interface LeaseStore {
  /** Claim (create-or-overwrite) the lease for userId with playbackToken. */
  claim(userId: string, playbackToken: string, now: Date): Promise<void>;
  /**
   * Renew the lease iff it is currently held by playbackToken.
   * Returns the number of rows updated (0 or 1) — 0 means "not the holder".
   */
  renew(userId: string, playbackToken: string, now: Date): Promise<number>;
}

export type LeaseResult = { ok: true } | { ok: false; reason: "taken_over" };

/**
 * Decide the outcome of one heartbeat beat's playback-lease check.
 *
 * @param store          Injected lease store (prisma-backed in production).
 * @param userId         Authenticated user's ID.
 * @param playbackToken  The client's current playback token, or undefined for
 *                        a probe beat that carries no token (lease untouched).
 * @param claim          true only for the onPlay beat — always wins, upserts.
 *                        false for all routine beats — scoped renew, can fail.
 * @param now            Beat timestamp (caller controls the clock).
 */
export async function applyLease(
  store: LeaseStore,
  userId: string,
  playbackToken: string | undefined,
  claim: boolean,
  now: Date,
): Promise<LeaseResult> {
  // 1. No token → probe/access-check beat. Skip the lease entirely.
  if (playbackToken === undefined) {
    return { ok: true };
  }

  // 2. Claim → always wins. Single atomic upsert; never taken_over.
  if (claim) {
    await store.claim(userId, playbackToken, now);
    return { ok: true };
  }

  // 3. Routine renew → scoped update. count === 0 means someone else claimed
  // the lease (or the row is missing) → fail closed → taken_over.
  const count = await store.renew(userId, playbackToken, now);
  if (count === 0) {
    return { ok: false, reason: "taken_over" };
  }
  return { ok: true };
}
