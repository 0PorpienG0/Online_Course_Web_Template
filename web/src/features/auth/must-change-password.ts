// D4 — pure predicate: does this user have a temp password they must replace
// before using the app? `mustChangePassword` is a Better Auth additionalField
// (see auth.ts), so it's typed loosely here — callers cast the session user
// (see session-guard.server.ts / must-change-password/page.tsx).
export function shouldForcePasswordChange(
  user: { mustChangePassword?: boolean | null } | null | undefined,
): boolean {
  return user?.mustChangePassword === true;
}
