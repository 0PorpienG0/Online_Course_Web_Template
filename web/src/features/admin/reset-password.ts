"use server";

// ST-3: resetStudentPasswordAction server action.
//
// Thin glue layer: wires sessionGuard + the Prisma/Better-Auth-backed admin
// stores to resetStudentPassword (all the testable branching logic lives in
// reset-password-core.ts). Mirrors src/features/admin/register.ts.
//
// Security invariants (proven by reset-password-core.test.ts + stores.ts's
// forwarded-headers resetPassword call):
//   - sessionGuard() runs first — no store access at all if the caller has no
//     valid session.
//   - resetStudentPassword resolves the actor's role fresh from Prisma
//     (Arch-1) and authorizes (admin-only) BEFORE generating a temp password
//     or resetting the account's password.
//   - actorUserId always comes from the session (guard.user.id), never from
//     client input.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, passwordResetStore } from "./stores";
import { resetStudentPassword, type ResetPasswordResult } from "./reset-password-core";

/**
 * Admin-gated reset of an existing student's password. Returns the
 * generated temp password once — the caller is responsible for showing it
 * to the admin exactly once and never persisting/logging it.
 *
 * @param input.targetUserId  The user whose password is being reset.
 */
export async function resetStudentPasswordAction(input: {
  targetUserId: string;
}): Promise<ResetPasswordResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return resetStudentPassword(
    { roleStore, passwordResetStore },
    {
      actorUserId: guard.user.id,
      targetUserId: input.targetUserId,
    },
  );
}
