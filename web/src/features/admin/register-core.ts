// T4: pure admin-direct student registration decision logic. No Prisma, no
// "server-only" — mirrors revoke-core.ts: the caller (register.ts) resolves
// the concrete stores and this function is fully unit-testable with
// in-memory fakes.
//
// Gate order (mirrors revoke-core's "gate before I/O"): input validation
// happens BEFORE any store call at all (not even getUserRole), then the
// authz gate runs BEFORE generating a temp password or calling
// createStudent — a non-admin actor must trigger ZERO createStudent calls.

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import type { RoleStore, UserProvisionStore } from "./types";
import { generateTempPassword } from "./temp-password";

export interface RegisterStores {
  roleStore: RoleStore;
  userProvisionStore: UserProvisionStore;
}

export interface RegisterInput {
  actorUserId: string;
  email: string;
  name: string;
}

/**
 * `"unauthorized"` is only ever produced by the "use server" wrapper's
 * session-guard failure case — registerStudent itself never returns it (same
 * convention as RevokeReason).
 */
export type RegisterReason = AdminAuthzReason | "unauthorized" | "email_in_use" | "invalid_input";

export type RegisterResult =
  | { ok: false; reason: RegisterReason }
  | { ok: true; userId: string; tempPassword: string };

function isValidEmailShape(email: string): boolean {
  const at = email.indexOf("@");
  if (at <= 0) return false; // require a non-empty local part
  const dot = email.indexOf(".", at + 1);
  return dot > at;
}

/**
 * Admin-direct registration of a brand-new student account. The temp
 * password is generated here (never by the caller) and returned once for
 * the admin to pass out-of-band.
 *
 * Order:
 *   1. Validate input (trim email+name) — reject BEFORE any store call.
 *   2. Resolve the actor's authoritative role (Arch-1: fresh from Prisma).
 *   3. authorizeAdminAction — refuse BEFORE generating a password or
 *      creating anything.
 *   4. Generate a temp password, create the account.
 *   5. Map a duplicate-email refusal from the store to "email_in_use".
 */
export async function registerStudent(
  stores: RegisterStores,
  input: RegisterInput,
): Promise<RegisterResult> {
  const email = input.email.trim();
  const name = input.name.trim();

  // 1. Validate — zero store calls on failure.
  if (name.length === 0 || email.length === 0 || !isValidEmailShape(email)) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Authorize BEFORE any password generation or account creation.
  const gate = authorizeAdminAction({ action: "register", role, ownsCourse: false });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 4. Create the account with a fresh temp password.
  const tempPassword = generateTempPassword();
  const created = await stores.userProvisionStore.createStudent({ email, name, password: tempPassword });

  // 5. Map refusal.
  if (!created.ok) {
    return { ok: false, reason: "email_in_use" };
  }

  return { ok: true, userId: created.userId, tempPassword };
}
