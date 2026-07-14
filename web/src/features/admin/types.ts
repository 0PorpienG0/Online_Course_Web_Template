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
  | "manageCourse"
  | "resetPassword";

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

/** Assignable teachers for the admin create-course form's teacher picker (T3). */
export interface TeacherListStore {
  listTeachers(): Promise<UserOption[]>;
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

// ---------------------------------------------------------------------------
// T2 — admin-direct course authoring (create/edit/delete). Kept as a
// separate `CourseWriteStore` interface rather than folded into `CourseStore`
// above: several existing fakes (enroll-core.test.ts,
// enrollable-courses-core.test.ts) are typed as exactly `CourseStore` object
// literals, and adding new required members there would break them for no
// benefit — none of those callers need course-authoring writes. The real
// Prisma-backed `courseStore` in stores.ts implements both interfaces on the
// same object.
// ---------------------------------------------------------------------------

/** Course access type — mirrors the Prisma `AccessType` enum 1:1 (same
 * local-string-union convention as `Role` above, so this contract never
 * couples to the generated client's exact enum export). */
export type CourseAccessType = "lifetime" | "duration";

/** Insert shape for a new course row (T2 create-course-core). */
export interface CreateCourseData {
  title: string;
  description?: string | null;
  slug: string;
  teacherId: string;
  accessType: CourseAccessType;
  durationDays?: number | null;
  watchTimeCapHours?: number | null;
}

/** Full course row read shape, for findById (T3 edit-form prefill). */
export interface CourseRow {
  id: string;
  title: string;
  description: string | null;
  slug: string;
  thumbnailUrl: string | null;
  priceTHB: number | null;
  teacherId: string;
  accessType: CourseAccessType;
  durationDays: number | null;
  watchTimeCapHours: number | null;
  /** F11 — publish/draft. New courses are born draft (Prisma default false). */
  published: boolean;
}

/** Partial metadata update (T3 edit-course). */
export interface CourseMetaPatch {
  title?: string;
  description?: string | null;
  slug?: string;
  thumbnailUrl?: string | null;
  priceTHB?: number | null;
  accessType?: CourseAccessType;
  durationDays?: number | null;
  watchTimeCapHours?: number | null;
}

/** Course write/lookup seam for admin-direct authoring. */
export interface CourseWriteStore {
  /** Insert one course. Throws Prisma P2002 on the `slug` unique conflict. */
  createCourse(data: CreateCourseData): Promise<{ id: string; slug: string }>;
  findById(id: string): Promise<CourseRow | null>;
  updateMeta(id: string, patch: CourseMetaPatch): Promise<void>;
  deleteCourse(id: string): Promise<void>;
  /** Count of enrollments in a course (T4 pre-delete guard). */
  countEnrollments(id: string): Promise<number>;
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
// ST-3 — admin-gated password reset (D2) + arm mustChangePassword (D6).
// ---------------------------------------------------------------------------

/** Admin-gated password reset (Better Auth admin plugin setUserPassword). */
export interface PasswordResetStore {
  resetPassword(userId: string, newPassword: string): Promise<void>;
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

// ---------------------------------------------------------------------------
// F3 — per-course student roster (admin course editor). Read side only; the
// revoke button reuses revokeEnrollmentAction/revoke-core.ts as-is.
// ---------------------------------------------------------------------------

/** One row in a per-course student roster: the enrollment's terms/usage
 * joined to the enrolled user's name/email. */
export interface CourseStudentRow {
  userId: string;
  name: string;
  email: string;
  enrolledAt: Date;
  expiresAt: Date | null;
  watchSecondsUsed: number;
  watchCapSeconds: number | null;
}

/** Per-course student listing (F3). Kept as a SEPARATE interface from
 * EnrollmentListStore above (same reason CourseWriteStore is separate from
 * CourseStore, documented elsewhere in this file): revoke-list-core.test.ts
 * types its fake `enrollmentListStore` as an exact `EnrollmentListStore`
 * object literal ({listAllForUser, listOwnedForUser} only), and adding a new
 * required member directly to that interface would break it for no benefit.
 * The real `enrollmentListStore` in stores.ts implements both interfaces on
 * the same object. */
export interface CourseRosterListStore {
  /** Every enrollment in a course, including the teacher's own preview
   * self-enrollment (if any) — the caller (course-roster-core.ts) filters
   * that row out, keeping the "exclude the teacher" decision testable in
   * pure code rather than baked into the query. */
  listStudentsInCourse(courseId: string): Promise<CourseStudentRow[]>;
}

// ---------------------------------------------------------------------------
// T5 — admin course-tree authoring (sections + lessons). 2-level tree only:
// sections are type:"container" with parentId:null; lessons are
// type:"lesson" with parentId:<a container's id>. Mirrors the local
// string-union convention (Role, CourseAccessType) for the Prisma
// ContentNodeType enum.
// ---------------------------------------------------------------------------

export type ContentNodeType = "container" | "lesson";

/** Minimal node row for ownership + invariant resolution (findNode). */
export interface NodeRow {
  id: string;
  courseId: string;
  parentId: string | null;
  type: ContentNodeType;
}

/** A sibling's id + order, for nextOrder/swap (reorder-core.ts). */
export interface SiblingRow {
  id: string;
  order: number;
}

/** Insert shape for a new ContentNode row (createSection/createLesson). */
export interface CreateNodeData {
  courseId: string;
  parentId: string | null;
  type: ContentNodeType;
  title: string;
  order: number;
  bunnyVideoId?: string | null;
}

/** Course-tree node write/lookup seam for admin course authoring (T5). */
export interface ContentNodeStore {
  findNode(nodeId: string): Promise<NodeRow | null>;
  listSiblings(courseId: string, parentId: string | null): Promise<SiblingRow[]>;
  createNode(data: CreateNodeData): Promise<{ id: string }>;
  renameNode(nodeId: string, title: string): Promise<void>;
  deleteNode(nodeId: string): Promise<void>;
  /** Exchange two siblings' `order` values inside a single prisma.$transaction
   * (CQ2) so a mid-swap failure can never leave both rows with the same order. */
  reorderSwap(a: { id: string; order: number }, b: { id: string; order: number }): Promise<void>;
}

/** Course-ownership check needed by content-node-core.ts. A narrower seam
 * than the full CourseStore so a fake only needs to implement one method —
 * the real courseStore in stores.ts already satisfies this via structural
 * typing (it has isCourseTaughtBy). */
export interface CourseOwnershipStore {
  isCourseTaughtBy(courseId: string, userId: string): Promise<boolean>;
}

// ---------------------------------------------------------------------------
// F11 — publish/draft toggle seams. Kept as SEPARATE interfaces (same reason
// CourseWriteStore is separate from CourseStore, and LessonVideoStore is
// separate from ContentNodeStore): several existing tests type their fakes
// as exact ContentNodeStore/CourseOwnershipStore object literals, and adding
// a new required member to those interfaces directly would break them for no
// benefit. The real nodeStore/courseStore in stores.ts implement these too.
// ---------------------------------------------------------------------------

/** Publish/draft toggle for a single ContentNode (a lesson, in practice —
 * the UI only exposes this for lessons, though the field exists on every
 * node). */
export interface NodePublishStore {
  setNodePublished(nodeId: string, published: boolean): Promise<void>;
}

/** Publish/draft toggle for a Course. */
export interface CoursePublishStore {
  setCoursePublished(courseId: string, published: boolean): Promise<void>;
}

// ---------------------------------------------------------------------------
// T4 (PR-3A) — Bunny video linkage on a lesson node.
// ---------------------------------------------------------------------------

/** The normalized Bunny transcode status persisted on a lesson node.
 * Mirrors BunnyVideoStatus from bunny-stream.ts (kept as a local union so this
 * contract doesn't runtime-import the server-only Bunny module). */
export type LessonVideoStatus = "uploading" | "processing" | "finished" | "errored";

/** A lesson node's Bunny-relevant fields, for resolveStatus (video-attach-core.ts).
 * `findNode`'s NodeRow doesn't carry bunnyVideoId/bunnyStatus (widening it would
 * break existing ContentNodeStore fakes), so this is a dedicated read shape. */
export interface LessonVideoRef {
  courseId: string;
  type: ContentNodeType;
  bunnyVideoId: string | null;
  bunnyStatus: string | null;
  /** Liveness deadline (interrupted-upload recovery): mint seeds
   * `now + GRACE_MS`, and the heartbeat extends it while uploading. OPTIONAL
   * so existing in-memory fakes/fixtures compile without widening; the real
   * getVideoRef selects it. `null` = never minted / legacy row. */
  bunnyUploadExpiresAt?: Date | null;
}

/** Read+write seam for attaching/updating a lesson node's Bunny video fields
 * (T4). Kept separate from ContentNodeStore (same reason CourseWriteStore is
 * separate from CourseStore): existing exact-literal ContentNodeStore fakes
 * must not gain new required members. The real nodeStore in stores.ts
 * implements both. */
export interface LessonVideoStore {
  /** Store the Bunny video GUID on a lesson (upload start). */
  setBunnyGuid(nodeId: string, bunnyVideoId: string): Promise<void>;
  /** Update the persisted transcode status. */
  setBunnyStatus(nodeId: string, bunnyStatus: LessonVideoStatus): Promise<void>;
  /** Backfill the video duration once Bunny reports it (finished). */
  backfillDuration(nodeId: string, durationSeconds: number): Promise<void>;
  /** Record the upload liveness deadline (seeded at mint, extended by the
   * heartbeat while a tus upload runs). Enables the expiry floor to flip a
   * provably-interrupted "uploading" row to "errored". */
  setUploadDeadline(nodeId: string, expiresAt: Date): Promise<void>;
  /** Clear video linkage (abandon/reconcile) — null guid + null status. */
  clearVideo(nodeId: string): Promise<void>;
  /** Read a lesson's courseId/type/bunnyVideoId/bunnyStatus (resolveStatus). */
  getVideoRef(nodeId: string): Promise<LessonVideoRef | null>;
}

// ---------------------------------------------------------------------------
// T3 (PR-3B) — best-effort Bunny cleanup on node delete.
// ---------------------------------------------------------------------------

/** Read-only seam for enumerating the Bunny video guid(s) a node-delete
 * should also clean up. Kept separate from LessonVideoStore/ContentNodeStore
 * (same reason CourseWriteStore is separate from CourseStore): existing
 * exact-literal fakes must not gain new required members. The real
 * `nodeStore` in stores.ts implements this too. */
export interface VideoCleanupStore {
  /** Bunny guids to delete when this node is removed: a lesson node → its own
   *  bunnyVideoId (if any); a section node → its child lessons' bunnyVideoIds. */
  listDescendantVideoGuids(nodeId: string): Promise<string[]>;
  /** All Bunny video guids under a course, to clean up before a whole-course
   *  delete cascades away its content nodes. */
  listCourseVideoGuids(courseId: string): Promise<string[]>;
}

// ---------------------------------------------------------------------------
// Chapter creation tool PR-A — pure in-video Chapter authoring
// (startSeconds + title per lesson ContentNode). Mirrors the T5 ContentNode
// seams above: a narrow store interface per concern, local string-union
// convention for enums, and a dedicated lookup shape (LessonForChapterRow)
// rather than widening NodeRow (same reason LessonVideoRef is separate).
// ---------------------------------------------------------------------------

/** One Chapter marker row. */
export interface ChapterRow {
  id: string;
  lessonId: string;
  startSeconds: number;
  title: string;
}

/** Insert shape for a new Chapter row (createChapter). */
export interface CreateChapterData {
  lessonId: string;
  startSeconds: number;
  title: string;
}

/** Chapter write/lookup seam for admin chapter authoring. */
export interface ChapterStore {
  findChapterById(id: string): Promise<ChapterRow | null>;
  listByLesson(lessonId: string): Promise<ChapterRow[]>;
  /** Insert one chapter. Throws Prisma P2002 on the
   *  `@@unique([lessonId,startSeconds])` conflict. */
  createChapter(data: CreateChapterData): Promise<{ id: string }>;
  updateTitle(id: string, title: string): Promise<void>;
  /** Throws Prisma P2002 on the `@@unique([lessonId,startSeconds])` conflict. */
  moveChapter(id: string, startSeconds: number): Promise<void>;
  deleteChapter(id: string): Promise<void>;
}

/** Minimal lesson row for ownership + ER2 duration-bound resolution
 * (findLessonForChapter). A dedicated read shape rather than widening
 * NodeRow — same reason LessonVideoRef is kept separate from NodeRow. */
export interface LessonForChapterRow {
  id: string;
  courseId: string;
  type: ContentNodeType;
  durationSeconds: number | null;
}

/** Lesson lookup seam needed by chapter-core.ts. */
export interface LessonLookupStore {
  findLessonForChapter(lessonId: string): Promise<LessonForChapterRow | null>;
}
