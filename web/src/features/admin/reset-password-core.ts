// ST-3: pure admin-gated password-reset decision logic. No Prisma, no
// "server-only" — mirrors register-core.ts: the caller (reset-password.ts)
// resolves the concrete stores and this function is fully unit-testable with
// in-memory fakes.
//
// Gate order (mirrors register-core's "gate before I/O"): input validation
// happens BEFORE any store call at all (not even getUserRole), then the
// authz gate runs BEFORE generating a temp password or calling
// passwordResetStore.resetPassword — a non-admin actor must trigger ZERO
// resetPassword calls. A password reset is admin-only (not course-scoped),
// so `ownsCourse` is always passed as false.

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import type { RoleStore, PasswordResetStore } from "./types";
import { generateTempPassword } from "./temp-password";

export interface ResetPasswordStores {
  roleStore: RoleStore;
  passwordResetStore: PasswordResetStore;
}

export interface ResetPasswordInput {
  actorUserId: string;
  targetUserId: string;
}

/**
 * `"unauthorized"` is only ever produced by the "use server" wrapper's
 * session-guard failure case — resetStudentPassword itself never returns it
 * (same convention as RegisterReason).
 */
export type ResetPasswordReason = AdminAuthzReason | "unauthorized" | "invalid_input";

export type ResetPasswordResult =
  | { ok: false; reason: ResetPasswordReason }
  | { ok: true; tempPassword: string };

/**
 * Admin-gated reset of an existing student's password. The temp password is
 * generated here (never by the caller) and returned once for the admin to
 * pass out-of-band.
 *
 * Order:
 *   1. Validate input (trim targetUserId) — reject BEFORE any store call.
 *   2. Resolve the actor's authoritative role (Arch-1: fresh from Prisma).
 *   3. authorizeAdminAction — refuse BEFORE generating a password.
 *   4. Generate a temp password, reset the account's password.
 */
export async function resetStudentPassword(
  stores: ResetPasswordStores,
  input: ResetPasswordInput,
): Promise<ResetPasswordResult> {
  const targetUserId = input.targetUserId.trim();

  // 1. Validate — zero store calls on failure.
  if (targetUserId.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Authorize BEFORE any password generation. Not course-scoped, so
  // ownsCourse is always false.
  const gate = authorizeAdminAction({ action: "resetPassword", role, ownsCourse: false });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 4. Reset the password with a fresh temp password.
  const tempPassword = generateTempPassword();
  await stores.passwordResetStore.resetPassword(targetUserId, tempPassword);

  return { ok: true, tempPassword };
}
