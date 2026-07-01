// Branch B — T5: pure enroll orchestration, injected stores, testable with
// in-memory fakes. Mirrors the save-position-core.ts split (pure core + thin
// "use server" wrapper in enroll.ts) and lease-core.ts's DI pattern.
//
// Arch-3: bulk enrollment is per-row — a single studentUserIds array of
// length 1 IS the single-enroll case; there is no separate code path.
//
// Gate order (mirrors authorizeAdminAction's callers elsewhere):
//   1. role = roleStore.getUserRole(actorUserId) — Arch-1: fresh from Prisma.
//   2. ownsCourse = teacher ? courseStore.isCourseTaughtBy(...) : false.
//   3. authorizeAdminAction({action:"enroll", role, ownsCourse}) — refuse
//      BEFORE any course probe or write.
//   4. courseStore.findPolicy(courseId) — null → course_not_found.
//   5. resolveEnrollmentTerms(policy, override, now) — the one HOURS/DAYS →
//      SECONDS/absolute-expiry conversion boundary.
//   6. Per student, in order: create() and partition into enrolled /
//      alreadyEnrolled (P2002, idempotent) / failed (any other error).

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import { resolveEnrollmentTerms } from "./enrollment-terms";
import { isUniqueViolation } from "./is-unique-violation";
import type {
  RoleStore,
  CourseStore,
  EnrollmentWriteStore,
  EnrollmentOverride,
} from "./types";

export interface EnrollStores {
  roleStore: RoleStore;
  courseStore: CourseStore;
  enrollmentWriteStore: EnrollmentWriteStore;
}

export interface EnrollInput {
  actorUserId: string;
  courseId: string;
  /** Single enroll = length-1 array (Arch-3: bulk is per-row). */
  studentUserIds: string[];
  override?: EnrollmentOverride;
  now?: Date;
}

// "unauthorized" is never returned by enrollStudents itself (there is no
// session concept at this pure layer) — it exists only so the "use server"
// wrapper's return type unifies with its own guard-failure case.
export type EnrollReason =
  | AdminAuthzReason
  | "course_not_found"
  | "invalid_override"
  | "unauthorized";

// The override is client-supplied and reaches here untrusted (the "use server"
// wrapper forwards it verbatim). An explicitly-provided cap/duration must be a
// finite, non-negative number; `null` (intentional uncapped/lifetime) and
// `undefined` (fall back to the course default) are both valid. Without this
// guard a negative durationDays would silently create an already-expired
// enrollment, and a negative cap an already-locked one — the client `min={0}`
// is UI-only and a direct action call bypasses it.
function isOverrideValid(override?: EnrollmentOverride): boolean {
  if (!override) return true;
  for (const value of [override.watchTimeCapHours, override.durationDays]) {
    if (value === undefined || value === null) continue;
    if (!Number.isFinite(value) || value < 0) return false;
  }
  return true;
}

export type EnrollResult =
  | { ok: false; reason: EnrollReason }
  | { ok: true; enrolled: string[]; alreadyEnrolled: string[]; failed: string[] };

export async function enrollStudents(
  stores: EnrollStores,
  input: EnrollInput,
): Promise<EnrollResult> {
  const { roleStore, courseStore, enrollmentWriteStore } = stores;
  const { actorUserId, courseId, studentUserIds, override, now } = input;

  // 1-3. Authorization gate — BEFORE any course probe or write.
  const role = await roleStore.getUserRole(actorUserId);
  const ownsCourse =
    role === "teacher" ? await courseStore.isCourseTaughtBy(courseId, actorUserId) : false;

  const gate = authorizeAdminAction({ action: "enroll", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 3b. Validate the client-supplied override BEFORE any course probe or
  //     write — reject negative/non-finite cap or duration rather than
  //     silently persist a broken (already-expired / already-locked) enrollment.
  if (!isOverrideValid(override)) {
    return { ok: false, reason: "invalid_override" };
  }

  // 4. Course policy lookup.
  const policy = await courseStore.findPolicy(courseId);
  if (policy === null) {
    return { ok: false, reason: "course_not_found" };
  }

  // 5. Resolve DB-ready terms once, shared by every row in this batch.
  const terms = resolveEnrollmentTerms(policy, override, now);

  // 6. Per-student writes, partitioned by outcome.
  const enrolled: string[] = [];
  const alreadyEnrolled: string[] = [];
  const failed: string[] = [];

  for (const studentUserId of studentUserIds) {
    try {
      await enrollmentWriteStore.create(studentUserId, courseId, terms);
      enrolled.push(studentUserId);
    } catch (e) {
      if (isUniqueViolation(e)) {
        alreadyEnrolled.push(studentUserId);
      } else {
        failed.push(studentUserId);
      }
    }
  }

  return { ok: true, enrolled, alreadyEnrolled, failed };
}
