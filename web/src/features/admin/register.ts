"use server";

// T4: registerStudentAction server action.
//
// Thin glue layer: wires sessionGuard + the Prisma/Better-Auth-backed admin
// stores to registerStudent (all the testable branching logic lives in
// register-core.ts). Mirrors src/features/admin/revoke.ts.
//
// Security invariants (proven by register-core.test.ts + stores.ts's
// no-headers createUser call):
//   - sessionGuard() runs first — no store access at all if the caller has no
//     valid session.
//   - registerStudent resolves the actor's role fresh from Prisma (Arch-1)
//     and authorizes BEFORE generating a temp password or creating the
//     account.
//   - actorUserId always comes from the session (guard.user.id), never from
//     client input.
//   - userProvisionStore.createStudent calls auth.api.createUser with no
//     headers, so the admin's own session is never swapped for the new
//     student's.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { roleStore, userProvisionStore } from "./stores";
import { registerStudent, type RegisterResult } from "./register-core";

/**
 * Admin-direct registration of a brand-new student account. Returns the
 * generated temp password once — the caller is responsible for showing it
 * to the admin exactly once and never persisting/logging it.
 *
 * @param input.email  The new student's email.
 * @param input.name   The new student's display name.
 */
export async function registerStudentAction(input: {
  email: string;
  name: string;
}): Promise<RegisterResult> {
  const guard = await sessionGuard();
  if (!guard.ok) {
    return { ok: false, reason: "unauthorized" };
  }

  return registerStudent(
    { roleStore, userProvisionStore },
    {
      actorUserId: guard.user.id,
      email: input.email,
      name: input.name,
    },
  );
}
