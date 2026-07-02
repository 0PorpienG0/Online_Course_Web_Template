// Branch B — T7: pure force-release decision logic. Mirrors save-position-core.ts
// / capabilities.ts pattern: no I/O, no "server-only" — callers inject the store
// interfaces (RoleStore, LeaseReleaseStore from ./types) so every branch is
// unit-testable with in-memory fakes.
//
// Critical invariant (proven by force-release-core.test.ts): the authorization
// gate runs BEFORE the lease store is touched at all. A teacher (or any
// non-admin) must never cause leaseStore.release to be called — forceRelease
// is admin-only regardless of course ownership (see capabilities.ts).

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import type { RoleStore, LeaseReleaseStore } from "./types";

export interface ForceReleaseStores {
  roleStore: RoleStore;
  leaseStore: LeaseReleaseStore;
}

export interface ForceReleaseInput {
  /** Caller attempting the force-release — role is resolved fresh from Prisma. */
  actorUserId: string;
  /** The user whose PlaybackLease row should be deleted. */
  targetUserId: string;
}

export type ForceReleaseReason = AdminAuthzReason | "unauthorized";

export type ForceReleaseResult =
  | { ok: false; reason: ForceReleaseReason }
  | { ok: true };

/**
 * Force-release a user's playback lease, admin-only.
 *
 * Gate order:
 *   1. Resolve the actor's authoritative role (Arch-1: fresh from Prisma).
 *   2. authorizeAdminAction({action:"forceRelease", ...}) — a teacher always
 *      gets "admin_only" here, regardless of ownsCourse (ownership is
 *      irrelevant to this action, so we pass ownsCourse:false unconditionally).
 *      On refusal, return immediately — the lease store is never touched.
 *   3. On success, delete the target's PlaybackLease row (idempotent: deleting
 *      a user with no lease still resolves ok).
 */
export async function forceReleaseLease(
  stores: ForceReleaseStores,
  input: ForceReleaseInput,
): Promise<ForceReleaseResult> {
  const { roleStore, leaseStore } = stores;
  const { actorUserId, targetUserId } = input;

  const role = await roleStore.getUserRole(actorUserId);

  const gate = authorizeAdminAction({
    action: "forceRelease",
    role,
    ownsCourse: false,
  });

  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  await leaseStore.release(targetUserId);

  return { ok: true };
}
