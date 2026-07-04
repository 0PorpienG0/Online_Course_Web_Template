import "server-only";

import { cache } from "react";

import { resolveAdminAccess } from "./admin-access-core";
import { roleStore } from "./stores";
import type { Role } from "./types";

// getViewerRole — the single seam for reading the current viewer's role in an
// RSC render path. Before this, `roleStore.getUserRole(user.id)` was
// re-derived independently in every render-path file that needed it (the
// (app) layout, the admin layout, the admin page, ...), each issuing its own
// Prisma round trip for the SAME user in the SAME request. Wrapped in React's
// `cache()`, mirroring `requireSession` in
// src/features/auth/session-guard.server.ts: a layout and the page(s) it
// renders now share one role lookup per request instead of one each.
//
// Render-path only. The "use server" admin mutation actions (enroll-core,
// revoke-core, revoke-list-core, register-core, force-release-core,
// enrollable-courses-core) deliberately keep their own direct
// roleStore.getUserRole call — Arch-1 requires a fresh-per-mutation read, and
// each mutation is a separate server-action request where cache() gives no
// dedupe benefit and would only obscure that freshness guarantee.
export const getViewerRole = cache(
  async (userId: string): Promise<Role | null> => roleStore.getUserRole(userId),
);

// resolveIsStaff — derived convenience for the common "does this viewer see
// the admin surface" check (teacher or admin). Built on getViewerRole, so it
// shares the same cached fetch as any other caller in the request.
export async function resolveIsStaff(userId: string): Promise<boolean> {
  const role = await getViewerRole(userId);
  return resolveAdminAccess({ authenticated: true, role }) === "allow";
}
