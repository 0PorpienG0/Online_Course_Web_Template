// F3 — preview-as-student pure core. Two responsibilities, both DI'd with
// injected stores so they're testable with in-memory fakes (mirrors
// enroll-core.ts's pattern):
//
//   1. previewCourse — self-enrolls a course owner/admin into their own
//      (possibly draft) course, idempotently, UNCAPPED and with NO expiry,
//      so the ordinary enrollment gate + heartbeat crediting work unchanged
//      for a preview session. Mirrors enroll-core.ts's create-then-catch
//      P2002 idempotency pattern (enroll-core.ts:111-122).
//   2. resolveIsPreviewer — the unspoofable preview privilege predicate:
//      admin, OR a teacher who owns the course. Consumed by every F11 gate
//      site that needs to let a course owner/admin see their own draft
//      content (authorize-lesson.ts, load-watch-payload.ts, the course-home
//      page, mint/heartbeat routes). Server-derived ONLY: callers must pass
//      a fresh role/ownership lookup keyed off the authenticated session's
//      userId — this predicate never sees, and must never be driven by, a
//      client-supplied flag.

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import { isUniqueViolation } from "./is-unique-violation";
import type { RoleStore, EnrollmentWriteStore } from "./types";

// ---------------------------------------------------------------------------
// previewCourse — self-enroll gate
// ---------------------------------------------------------------------------

/**
 * Minimal course read/ownership surface previewCourse + resolveIsPreviewer
 * need — a narrow LOCAL seam over the real (much wider) CourseStore &
 * CourseWriteStore in ./types, so this module couples to only the two
 * methods it actually calls. The real Prisma-backed `courseStore` in
 * ./stores structurally satisfies this (findById's CourseRow has a superset
 * of the `slug` field this interface requires).
 */
export interface PreviewCourseStore {
  isCourseTaughtBy(courseId: string, userId: string): Promise<boolean>;
  findById(id: string): Promise<{ slug: string } | null>;
}

export interface PreviewStores {
  roleStore: RoleStore;
  courseStore: PreviewCourseStore;
  enrollmentWriteStore: EnrollmentWriteStore;
}

export interface PreviewInput {
  actorUserId: string;
  courseId: string;
}

export type PreviewReason = AdminAuthzReason | "course_not_found";

export type PreviewResult =
  | { ok: true; slug: string }
  | { ok: false; reason: PreviewReason };

/**
 * Self-enroll `actorUserId` into `courseId` for a preview session, iff they
 * are an admin or the owning teacher (authorizeAdminAction's "manageCourse"
 * gate — exactly the isPreviewer predicate). Enrollment is UNCAPPED and
 * NO-EXPIRY so the ordinary enrollment/heartbeat machinery never blocks a
 * previewer. Idempotent: a P2002 (@@unique([userId,courseId])) from an
 * already-existing enrollment is treated as success, not an error — any
 * OTHER create failure is rethrown, never swallowed.
 */
export async function previewCourse(
  stores: PreviewStores,
  input: PreviewInput,
): Promise<PreviewResult> {
  const { roleStore, courseStore, enrollmentWriteStore } = stores;
  const { actorUserId, courseId } = input;

  // 1-2. Authorization gate — BEFORE any course probe or write. Mirrors
  // enroll-core.ts's ordering.
  const role = await roleStore.getUserRole(actorUserId);
  const ownsCourse =
    role === "teacher" ? await courseStore.isCourseTaughtBy(courseId, actorUserId) : false;

  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 3. Course lookup — for the slug the caller navigates to.
  const course = await courseStore.findById(courseId);
  if (course === null) {
    return { ok: false, reason: "course_not_found" };
  }

  // 4. Self-enroll, idempotently.
  try {
    await enrollmentWriteStore.create(actorUserId, courseId, {
      watchCapSeconds: null,
      expiresAt: null,
    });
  } catch (e) {
    if (!isUniqueViolation(e)) {
      throw e; // never swallow an unexpected error as "already enrolled"
    }
    // Already enrolled — idempotent success, mirrors enroll-core.ts's
    // alreadyEnrolled bucket.
  }

  return { ok: true, slug: course.slug };
}

// ---------------------------------------------------------------------------
// resolveIsPreviewer — the shared publish-bypass predicate
// ---------------------------------------------------------------------------

/** Minimal seam resolveIsPreviewer needs — role lookup + ownership probe only. */
export interface PreviewRoleStores {
  roleStore: RoleStore;
  courseStore: Pick<PreviewCourseStore, "isCourseTaughtBy">;
}

/**
 * The unspoofable preview privilege predicate: admin, OR a teacher who owns
 * `courseId`. `userId` MUST come from the authenticated session — never a
 * client-supplied field — and role/ownership are always resolved fresh here
 * (Arch-1), never cached or trusted from a prior request.
 */
export async function resolveIsPreviewer(
  stores: PreviewRoleStores,
  userId: string,
  courseId: string,
): Promise<boolean> {
  const role = await stores.roleStore.getUserRole(userId);
  if (role === "admin") {
    return true;
  }
  if (role === "teacher") {
    return stores.courseStore.isCourseTaughtBy(courseId, userId);
  }
  return false;
}
