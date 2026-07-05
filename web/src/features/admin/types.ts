// Branch B — shared type & store-interface contract for admin-direct enrollment
// provisioning. Pure types only: NO runtime, NO "server-only", NO prisma import,
// so every layer (pure capability/terms fns, Prisma-backed stores, "use server"
// actions, and UI) imports the SAME shapes and cannot drift.
//
// Role source (Arch-1): the authoritative role is read from Prisma per mutation
// via RoleStore.getUserRole — never from the Better Auth session (better-auth/
// minimal carries no `role` field). `Role` is defined as a local string-union so
// this contract never couples to the generated client's exact enum export; the
// values match the Prisma `Role` enum 1:1.

export type Role = "student" | "teacher" | "admin";

/** Admin actions gated by authorizeAdminAction (capabilities.ts). */
export type AdminAction =
  | "enroll"
  | "revoke"
  | "forceRelease"
  | "register"
  | "createCourse"
  | "manageCourse";

/** Course access policy — the subset of a Course row that drives terms. */
export interface CoursePolicy {
  accessType: "lifetime" | "duration";
  durationDays: number | null;
  watchTimeCapHours: number | null;
}

/**
 * Optional per-enrollment override of the course defaults. Same units as the
 * course (HOURS / DAYS) — the ×3600 hours→seconds conversion lives in exactly
 * one place (resolveEnrollmentTerms), never here. `undefined` field = fall back
 * to the course default; an explicit `null` = "uncapped" / "lifetime".
 */
export interface EnrollmentOverride {
  watchTimeCapHours?: number | null;
  durationDays?: number | null;
}

/** Resolved, DB-ready enrollment terms (seconds + absolute expiry). */
export interface EnrollmentTerms {
  watchCapSeconds: number | null;
  expiresAt: Date | null;
}

// ---------------------------------------------------------------------------
// Lightweight option rows for the admin UI pickers.
// ---------------------------------------------------------------------------

export interface UserOption {
  id: string;
  name: string;
  email: string;
}

export interface CourseOption {
  id: string;
  title: string;
}

// ---------------------------------------------------------------------------
// Store interfaces (dependency-injection seams).
//
// The pure `-core` decision fns accept these interfaces and are unit-tested with
// in-memory fakes; admin/stores.ts provides the Prisma-backed implementations
// that structurally satisfy them. Mirrors the LeaseStore / EnrollmentStore
// pattern in video-protect (lease-core.ts, enrollment-guard.ts).
// ---------------------------------------------------------------------------

/** Arch-1 — authoritative role, read fresh from Prisma per mutation. */
export interface RoleStore {
  getUserRole(userId: string): Promise<Role | null>;
}

/** Course ownership (B4 teacher scoping), policy read, and UI listing. */
export interface CourseStore {
  isCourseTaughtBy(courseId: string, userId: string): Promise<boolean>;
  findPolicy(courseId: string): Promise<CoursePolicy | null>;
  listForSelect(): Promise<CourseOption[]>;
  /** Courses taught by `teacherId`, for actor-scoped listing (T1 enrollable-courses-core). */
  listOwnedBy(teacherId: string): Promise<CourseOption[]>;
}

/** Enrollment insert (enroll) + deleteMany (revoke, idempotent). */
export interface EnrollmentWriteStore {
  /** Insert one enrollment. Throws Prisma P2002 on the @@unique([userId,courseId]) conflict. */
  create(userId: string, courseId: string, terms: EnrollmentTerms): Promise<void>;
  /** deleteMany by (userId,courseId); returns rows deleted (0 = idempotent no-op). */
  deleteByUserCourse(userId: string, courseId: string): Promise<number>;
}

/** Student search for the enroll UI multi-select. */
export interface UserSearchStore {
  search(query: string, limit?: number): Promise<UserOption[]>;
}

/** Force-release: delete the single PlaybackLease row for a user (idempotent). */
export interface LeaseReleaseStore {
  release(userId: string): Promise<void>;
}

/** One active PlaybackLease row, joined to its user, for the force-release admin list. */
export interface LeaseRow {
  userId: string;
  name: string;
  email: string;
  lastSeenAt: Date;
}

/** List all active playback leases for the admin force-release UI (T10). */
export interface LeaseListStore {
  list(): Promise<LeaseRow[]>;
}

// ---------------------------------------------------------------------------
// T4 — admin-direct new-account provisioning (register).
// ---------------------------------------------------------------------------

/** Result of admin-direct account creation. */
export type CreateStudentResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "email_in_use" };

/** Admin-direct new-account creation (Better Auth admin plugin createUser). */
export interface UserProvisionStore {
  createStudent(input: { email: string; name: string; password: string }): Promise<CreateStudentResult>;
}

// ---------------------------------------------------------------------------
// User-first revoke UI — read side (A2 LOCKED scoping).
// ---------------------------------------------------------------------------

/** One course a user is enrolled in, for the user-first revoke roster. */
export interface EnrolledCourseRow {
  courseId: string;
  courseTitle: string;
  expiresAt: Date | null;
}

/** Read side of user-first revoke: a target user's enrollments, owner-scoped. */
export interface EnrollmentListStore {
  /** All of a user's enrollments (admin scope). */
  listAllForUser(userId: string): Promise<EnrolledCourseRow[]>;
  /** A user's enrollments only in courses taught by `teacherId` (teacher scope; SQL owner filter). */
  listOwnedForUser(userId: string, teacherId: string): Promise<EnrolledCourseRow[]>;
}
