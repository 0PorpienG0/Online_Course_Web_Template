// Shared /account test fixtures — the three lease states real data won't
// reliably show on demand, plus the missing-field degrade case:
//   - ACTIVE — a long, wrapping Thai name (long enough to actually wrap a
//     card; Thai runs narrower per-char than English but much taller, so a
//     short name would not exercise the wrap), student role
//   - IDLE — lastSeenAt comfortably outside the active window (hours ago),
//     teacher role
//   - NO LEASE + admin role + an empty-string name (the email must still
//     identify the user)
//
// These began life under the kit/account variant board and outlived it: when
// the board was retired on the "identity leads" pick, its fixtures were the
// one part worth keeping. They live in the feature now, not under
// src/app/(app)/kit/, because a feature's tests importing fixtures out of an
// app route was backwards — the dependency pointed from the thing that lasts
// to the thing that was always disposable.
//
// All dates are fixed/deterministic (never `new Date()` / `Date.now()`).
// `deriveAccountView` takes an injected `now`; `accountFixtureNow` is the
// fixed instant to pass it, with each fixture's `lastSeenAt` chosen relative
// to it so active/idle land on the correct side of
// LEASE_ACTIVE_WINDOW_SECONDS (60s).
//
// Test-only: no app route imports this.
import type { AccountInput } from "./account-core";

/** The fixed "now" these fixtures are derived against. */
export const accountFixtureNow: Date = new Date("2026-07-16T09:00:00+07:00");

/**
 * Lease active: last heartbeat 10 seconds ago, comfortably inside the 60s
 * window. Name is a long, formal Thai name chosen to actually wrap a card.
 */
export const accountLeaseActive: AccountInput = {
  name: "ธันยพร ศรีสุวรรณกิจเจริญพัฒนาการเรียนภาษาอังกฤษและคณิตศาสตร์ระดับมัธยมปลาย",
  email: "thanyaporn.srisuwan@example.com",
  role: "student",
  createdAt: new Date("2025-09-02T08:30:00+07:00"),
  lease: { lastSeenAt: new Date(accountFixtureNow.getTime() - 10 * 1000) },
};

/**
 * Lease idle: last heartbeat 5 hours ago — well outside the 60s window, so
 * the session is reported as gone, not merely between beats.
 */
export const accountLeaseIdle: AccountInput = {
  name: "วิชัย ประเสริฐกุล",
  email: "wichai.p@example.com",
  role: "teacher",
  createdAt: new Date("2025-11-20T13:00:00+07:00"),
  lease: { lastSeenAt: new Date(accountFixtureNow.getTime() - 5 * 3600 * 1000) },
};

/**
 * No lease at all (never played, or force-released) + admin role + the
 * missing-field degrade case: an empty-string name. The email must still be
 * enough to identify the account when the name is blank.
 */
export const accountNoLease: AccountInput = {
  name: "",
  email: "admin@example.com",
  role: "admin",
  createdAt: new Date("2025-01-10T09:00:00+07:00"),
  lease: null,
};

/** All three fixtures. The set's coverage is itself asserted in account-core.test.ts. */
export const accountFixtures: { id: string; input: AccountInput }[] = [
  { id: "lease-active", input: accountLeaseActive },
  { id: "lease-idle", input: accountLeaseIdle },
  { id: "no-lease", input: accountNoLease },
];
