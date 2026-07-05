// T2: pure admin-direct course creation decision logic. No Prisma, no
// "server-only" — mirrors register-core.ts: the caller (create-course.ts,
// T3) resolves the concrete stores and this function is fully unit-testable
// with in-memory fakes.
//
// Gate order (mirrors register-core / enroll-core's "gate before I/O"):
//   1. Validate input — title non-empty, teacherId field non-empty (structural;
//      which value actually gets used is resolved in step 4 below),
//      accessType valid, durationDays required+positive iff duration. Zero
//      store calls on failure — not even getUserRole.
//   2. Resolve the actor's authoritative role fresh (Arch-1: from Prisma via
//      RoleStore, never a client-supplied/session role).
//   3. authorizeAdminAction({action:"createCourse", ...}) — refuse BEFORE
//      any write. createCourse is not course-scoped, so ownsCourse is
//      always false here.
//   4. D2: a "teacher" actor is always forced onto themself (ignoring any
//      client-supplied teacherId, which cannot be trusted); an "admin"
//      actor's client-supplied teacherId is used as-is.
//   5. Insert with a slugified title + bounded P2002 retry (nextSlug bump
//      per attempt). No pre-check query — that would race; the insert
//      itself is the uniqueness check.

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import { isUniqueViolation } from "./is-unique-violation";
import { nextSlug, slugify } from "./slug-core";
import type { CourseAccessType, CourseWriteStore, RoleStore } from "./types";

export interface CreateCourseStores {
  roleStore: RoleStore;
  courseWriteStore: CourseWriteStore;
}

export interface CreateCourseInput {
  actorUserId: string;
  title: string;
  description?: string | null;
  /**
   * Client-supplied teacherId. Only actually used when the actor is an
   * admin — a teacher actor is always forced onto themself (D2), regardless
   * of what this field contains. Still required to be a non-empty string on
   * the input shape (validated in step 1) even for a teacher actor, since
   * the caller wrapper always has *some* teacherId to send (its own id).
   */
  teacherId: string;
  accessType: CourseAccessType;
  durationDays?: number | null;
  watchTimeCapHours?: number | null;
}

/**
 * "unauthorized" is only ever produced by the "use server" wrapper's
 * session-guard failure case — createCourse itself never returns it (same
 * convention as RegisterReason / EnrollReason).
 */
export type CreateCourseReason =
  | AdminAuthzReason
  | "unauthorized"
  | "invalid_input"
  | "slug_unavailable";

export type CreateCourseResult =
  | { ok: false; reason: CreateCourseReason }
  | { ok: true; courseId: string; slug: string };

// Bounded retry: attempts 0..MAX_ATTEMPTS-1 (6 total tries: base, then -2
// through -6). Exhausting this is astronomically unlikely for a per-title
// slug and signals a persistently unavailable slug rather than transient
// contention, so it is surfaced as a refusal rather than retried forever.
const MAX_ATTEMPTS = 6;

function isValidAccessType(value: unknown): value is CourseAccessType {
  return value === "lifetime" || value === "duration";
}

export async function createCourse(
  stores: CreateCourseStores,
  input: CreateCourseInput,
): Promise<CreateCourseResult> {
  const title = input.title.trim();
  const teacherIdInput = input.teacherId.trim();

  // 1. Validate — zero store calls on failure.
  if (title.length === 0 || teacherIdInput.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }
  if (!isValidAccessType(input.accessType)) {
    return { ok: false, reason: "invalid_input" };
  }
  if (input.accessType === "duration") {
    const durationDays = input.durationDays;
    if (typeof durationDays !== "number" || !Number.isFinite(durationDays) || durationDays <= 0) {
      return { ok: false, reason: "invalid_input" };
    }
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Authorize BEFORE any write. createCourse is not course-scoped.
  const gate = authorizeAdminAction({ action: "createCourse", role, ownsCourse: false });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 4. D2 — teacher forced to self; admin's client-supplied teacherId is used.
  const teacherId = role === "teacher" ? input.actorUserId : teacherIdInput;

  // 5. Insert with slug + bounded retry, catching P2002 only (no pre-check race).
  const base = slugify(title);
  const description = input.description ?? null;
  const durationDays = input.accessType === "duration" ? (input.durationDays ?? null) : null;
  const watchTimeCapHours = input.watchTimeCapHours ?? null;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const slug = nextSlug(base, attempt);
    try {
      const created = await stores.courseWriteStore.createCourse({
        title,
        description,
        slug,
        teacherId,
        accessType: input.accessType,
        durationDays,
        watchTimeCapHours,
      });
      return { ok: true, courseId: created.id, slug: created.slug };
    } catch (e) {
      if (!isUniqueViolation(e)) {
        throw e; // never silently swallow a non-collision error
      }
      // else: slug collision — retry with the next suffix.
    }
  }

  return { ok: false, reason: "slug_unavailable" };
}
