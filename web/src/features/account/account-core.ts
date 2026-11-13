/**
 * Pure view-model for the /account redesign (subtask 1).
 *
 * `requireSession()` returns `{ user, session }` where `user` carries
 * `id, name, email, createdAt, emailVerified, image?` — but NOT `role`. The
 * authoritative role lives in Prisma and is read per-request via
 * `getViewerRole(userId)` (`@/features/admin/viewer-role.server`). This
 * module therefore takes role as an INPUT and never reads a session or
 * touches Prisma directly — no I/O, no React, server-agnostic.
 *
 * The `PlaybackLease` row (`userId @id, playbackToken, lastSeenAt`) carries
 * no device, course, or IP field — "which device" is unrepresentable and
 * must never be implied. It also carries no staleness rule; this module
 * introduces one (`LEASE_ACTIVE_WINDOW_SECONDS`) purely for display.
 *
 * Copy tone (DESIGN.md Security Tone): the lease is *reported*, never
 * policed. No blame, no alarm, no "violation" framing — display-only.
 */
import { BEAT_SECONDS } from "@/features/video-protect/constants";
import type { Role } from "@/features/admin/types";

export type AccountRole = Role;

/** `null` means no lease row exists for this user at all. */
export type AccountLease = { lastSeenAt: Date } | null;

/** Everything the /account page needs to know about the viewer. */
export interface AccountInput {
  name: string;
  email: string;
  role: Role;
  createdAt: Date;
  lease: AccountLease;
}

/**
 * A client beats every `BEAT_SECONDS` (15s). Four consecutive missed beats
 * means the session is actually gone (closed tab, dead process, force-
 * release) rather than merely sitting between two beats — so the display
 * treats a lease "active" only within this window and "idle" past it.
 * Derived, not hardcoded, so it tracks BEAT_SECONDS if that ever changes.
 */
export const LEASE_ACTIVE_WINDOW_SECONDS = BEAT_SECONDS * 4;

export interface AccountLeaseView {
  status: "active" | "idle" | "none";
  lastSeenAt: Date | null;
}

export interface AccountView {
  name: string;
  email: string;
  roleLabel: string;
  memberSince: Date;
  lease: AccountLeaseView;
}

/**
 * Role -> Thai label. `Record<Role, string>` makes this exhaustive over the
 * union: adding a new Role member without adding a label here is a TYPE
 * error, not a silent fallback.
 */
const ROLE_LABELS: Record<Role, string> = {
  student: "นักเรียน",
  teacher: "ผู้สอน",
  admin: "ผู้ดูแลระบบ",
};

/**
 * Lease status from `lastSeenAt` vs `now`. A `lastSeenAt` slightly AHEAD of
 * `now` (clock skew between the server that wrote the heartbeat and the
 * server that renders this page) yields a negative age; clamp it to 0 rather
 * than let it fall through to "idle" as a negative-age bug.
 */
function deriveLeaseStatus(lease: AccountLease, now: Date): AccountLeaseView {
  if (lease === null) {
    return { status: "none", lastSeenAt: null };
  }

  const ageSeconds = Math.max(0, (now.getTime() - lease.lastSeenAt.getTime()) / 1000);
  const status = ageSeconds <= LEASE_ACTIVE_WINDOW_SECONDS ? "active" : "idle";

  return { status, lastSeenAt: lease.lastSeenAt };
}

/**
 * Derives the /account view-model. Pure: `now` is injected (never
 * `new Date()` internally) so lease-status boundaries are testable.
 */
export function deriveAccountView(input: AccountInput, now: Date): AccountView {
  return {
    name: input.name,
    email: input.email,
    roleLabel: ROLE_LABELS[input.role],
    memberSince: input.createdAt,
    lease: deriveLeaseStatus(input.lease, now),
  };
}
