"use server";

// Branch B — T7: force-release server action.
//
// Thin glue layer: wires sessionGuard + forceReleaseLease (all the testable
// branching logic) to the injected Prisma-backed stores. No business logic
// lives here; everything testable is in force-release-core.ts. Mirrors the
// save-position.ts pattern.
//
// Security invariants (proven by force-release-core.test.ts):
//   - sessionGuard() runs first — an unauthenticated caller never reaches
//     forceReleaseLease at all.
//   - forceReleaseLease resolves the actor's role fresh from Prisma (Arch-1)
//     and gates via authorizeAdminAction BEFORE touching the lease store — a
//     teacher (or student, or deleted user) can never delete a lease.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore } from "./stores";
import { leaseStore } from "@/features/video-protect/stores";
import { forceReleaseLease } from "./force-release-core";
import type { ForceReleaseResult } from "./force-release-core";

export async function forceReleaseAction(input: {
  targetUserId: string;
}): Promise<ForceReleaseResult> {
  const guard = await sessionGuard();

  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return forceReleaseLease(
    { roleStore, leaseStore },
    { actorUserId: guard.user.id, targetUserId: input.targetUserId },
  );
}
