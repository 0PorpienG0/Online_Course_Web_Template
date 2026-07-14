// Branch B — T1: pure authorization matrix for admin-direct enrollment
// provisioning (enroll / revoke / forceRelease). Mirrors the authorize-lesson.ts
// / lease-core.ts pattern: no I/O, no store lookups — callers resolve `role`
// (Arch-1: fresh from Prisma per mutation, never the session) and `ownsCourse`
// before calling this, then authorizeAdminAction makes the yes/no call.
//
// Truth table:
//   admin    → ok, for every action, regardless of ownsCourse.
//   teacher  → enroll/revoke/manageCourse: ok iff ownsCourse, else "not_owner";
//              forceRelease/resetPassword: always "admin_only" (ownership
//              never rescues them — a password reset is global, not
//              course-scoped, so teachers must not do it either).
//              register/createCourse: always ok, unconditionally (neither
//              mints/targets a course the caller must own, so ownsCourse is
//              irrelevant).
//   student  → always "not_staff", for every action.
//   null     → deleted user / missing role → same as student: "not_staff".

import type { AdminAction, Role } from "./types";

export type AdminAuthzReason = "not_staff" | "not_owner" | "admin_only";

export type AdminAuthzResult = { ok: true } | { ok: false; reason: AdminAuthzReason };

/**
 * Authorize an admin-direct enrollment action given the caller's role and
 * (for enroll/revoke) whether they own the target course.
 *
 * @param input.action      The action being attempted.
 * @param input.role        Caller's authoritative role, or null if the user
 *                          record is missing/deleted (no privilege).
 * @param input.ownsCourse  Whether a "teacher" caller owns the target course.
 *                          Ignored for admin (always ok), for
 *                          forceRelease/resetPassword (admin-only regardless
 *                          of ownership), and for register/createCourse
 *                          (unconditionally ok for teachers; not
 *                          course-scoped).
 */
export function authorizeAdminAction(input: {
  action: AdminAction;
  role: Role | null;
  ownsCourse: boolean;
}): AdminAuthzResult {
  const { action, role, ownsCourse } = input;

  if (role === "admin") {
    return { ok: true };
  }

  if (role === "teacher") {
    if (action === "register" || action === "createCourse") {
      // Not course-scoped: ownsCourse is irrelevant, no ownership rescue needed.
      return { ok: true };
    }
    if (action === "forceRelease" || action === "resetPassword") {
      return { ok: false, reason: "admin_only" };
    }
    // action is "enroll" | "revoke" | "manageCourse"
    return ownsCourse ? { ok: true } : { ok: false, reason: "not_owner" };
  }

  // role === "student" or role === null: no staff privilege at all.
  return { ok: false, reason: "not_staff" };
}
