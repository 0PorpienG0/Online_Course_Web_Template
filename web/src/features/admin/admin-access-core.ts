import type { Role } from "./types";

// Branch B (T8) — pure route-guard decision for the /admin subtree (Arch-2).
// Kept out of the layout so the three-way branch is unit-testable without a
// Next.js request/Prisma round-trip. The layout only wires sessionGuard +
// roleStore.getUserRole into this and redirects on "login"/"deny".
//
// This is a UI convenience gate, not the security boundary — the per-mutation
// authorizeAdminAction (capabilities.ts) is what actually enforces access on
// each admin server action.

export type AdminAccessDecision = "login" | "deny" | "allow";

export function resolveAdminAccess(input: {
  authenticated: boolean;
  role: Role | null;
}): AdminAccessDecision {
  if (!input.authenticated) return "login";
  if (input.role === "admin" || input.role === "teacher") return "allow";
  return "deny";
}
