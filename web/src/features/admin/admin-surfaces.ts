// T2 — single shared admin surface registry: the ONE source of truth for
// which /admin surfaces a given role may see. Both the /admin hub page and
// the /admin header nav consume this so they can never drift from the real
// capability gate (mirrors the derivation style of admin-access-core.ts /
// capabilities.ts).
//
// Visibility is DERIVED, never hand-maintained: a surface is visible to a
// role iff the role could EVER use it, for some input. Enroll/Revoke/Register
// are course-scoped or unconditional for staff, so teachers get the benefit
// of the doubt on ownership — we probe with ownsCourse: true and let
// authorizeAdminAction (capabilities.ts) make the real yes/no call. This
// module never reimplements that logic.

import { authorizeAdminAction } from "./capabilities";
import type { AdminAction, Role } from "./types";

export interface AdminSurface {
  label: string;
  href: string;
  description: string;
  action: AdminAction;
}

// Full catalog, in header-nav order. Kept as a module-level const and
// filtered per role by adminSurfacesForRole — this array is the only place
// surfaces are enumerated.
const ADMIN_SURFACES: AdminSurface[] = [
  {
    label: "Courses",
    href: "/admin/courses",
    description: "Create and manage courses — metadata, access policy, and content.",
    action: "createCourse",
  },
  {
    label: "Enroll",
    href: "/admin/enroll",
    description: "Grant learners access to a course — one at a time or in bulk.",
    action: "enroll",
  },
  {
    label: "Register",
    href: "/admin/register",
    description: "Create a new student account with a temporary password.",
    action: "register",
  },
  {
    label: "Revoke",
    href: "/admin/revoke",
    description: "Remove a learner's access to the courses they're enrolled in.",
    action: "revoke",
  },
  {
    label: "Leases",
    href: "/admin/leases",
    description: "View active playback sessions and force-release them.",
    action: "forceRelease",
  },
];

/**
 * The admin surfaces visible to `role`: the full catalog filtered to those
 * where `authorizeAdminAction({ action: surface.action, role, ownsCourse: true }).ok`
 * is true. Giving `ownsCourse: true` for the probe means course-scoped
 * actions (enroll/revoke) are visible to any teacher, since ownership is
 * resolved per-course at the point of use, not here.
 */
export function adminSurfacesForRole(role: Role | null): AdminSurface[] {
  return ADMIN_SURFACES.filter(
    (surface) =>
      authorizeAdminAction({ action: surface.action, role, ownsCourse: true }).ok,
  );
}
