// Branch B (T2) — Prisma-backed admin stores. Structurally satisfies the
// store interfaces defined in ./types (RoleStore, CourseStore,
// EnrollmentWriteStore, UserSearchStore) so the "use server" admin actions
// can inject these without ever coupling to a concrete Prisma import
// themselves. Mirrors the pattern in src/features/video-protect/stores.ts:
// each method is a SINGLE prisma statement.

import "server-only";

import { headers } from "next/headers";
import { prisma } from "@/shared/db/client";
import { auth } from "@/features/auth/auth";
import {
  toAdminCourseListRow,
  type AdminCourseListRow,
  type AdminCourseListStore,
} from "./admin-course-list-core";
import type {
  RoleStore,
  CourseStore,
  CourseWriteStore,
  CreateCourseData,
  CourseRow,
  CourseMetaPatch,
  EnrollmentWriteStore,
  UserSearchStore,
  TeacherListStore,
  LeaseListStore,
  LeaseRow,
  Role,
  CoursePolicy,
  UserProvisionStore,
  CreateStudentResult,
  PasswordResetStore,
  EnrollmentListStore,
  EnrolledCourseRow,
  CourseRosterListStore,
  CourseStudentRow,
  ContentNodeStore,
  NodeRow,
  SiblingRow,
  CreateNodeData,
  LessonVideoStore,
  LessonVideoStatus,
  LessonVideoRef,
  VideoCleanupStore,
  ChapterStore,
  ChapterRow,
  CreateChapterData,
  LessonLookupStore,
  LessonForChapterRow,
  NodePublishStore,
  CoursePublishStore,
} from "./types";

// ---------------------------------------------------------------------------
// Prisma-backed RoleStore — Arch-1: role always read fresh from Prisma.
// ---------------------------------------------------------------------------

export const roleStore = {
  async getUserRole(userId: string): Promise<Role | null> {
    const row = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return (row?.role ?? null) as Role | null;
  },
} satisfies RoleStore;

// ---------------------------------------------------------------------------
// Prisma-backed CourseStore — ownership (B4 teacher scoping), policy, listing.
// ---------------------------------------------------------------------------

// Shared Prisma selection for the rich admin list (both scopes). `contentNodes`
// is filtered to lessons here so `toAdminCourseListRow` can count by length;
// enrollments ride the `_count` aggregate. Kept a module const so the admin and
// teacher-scoped queries can never drift in what they select.
const ADMIN_LIST_SELECT = {
  id: true,
  title: true,
  slug: true,
  thumbnailUrl: true,
  published: true,
  teacher: { select: { name: true } },
  _count: { select: { enrollments: true } },
  contentNodes: { where: { type: "lesson" }, select: { id: true } },
} as const;

export const courseStore = {
  async isCourseTaughtBy(courseId: string, userId: string): Promise<boolean> {
    const row = await prisma.course.findUnique({
      where: { id: courseId },
      select: { teacherId: true },
    });
    return row?.teacherId === userId;
  },

  async findPolicy(courseId: string): Promise<CoursePolicy | null> {
    const row = await prisma.course.findUnique({
      where: { id: courseId },
      select: { accessType: true, durationDays: true, watchTimeCapHours: true },
    });
    return row as CoursePolicy | null;
  },

  listForSelect() {
    return prisma.course.findMany({
      select: { id: true, title: true },
      orderBy: { title: "asc" },
    });
  },

  listOwnedBy(teacherId: string) {
    return prisma.course.findMany({
      where: { teacherId },
      select: { id: true, title: true, published: true },
      orderBy: { title: "asc" },
    });
  },

  // -------------------------------------------------------------------------
  // Redesign (decision 4a) — the RICH admin-list aggregate. The plain list was
  // title-only; the redesigned `/admin/courses` needs thumbnail + published +
  // per-course lesson & enrollment counts + owning teacher. One query per
  // scope: admin sees every course, a teacher only their own (mirrors
  // listForSelect / listOwnedBy). `contentNodes` is filtered to lessons in the
  // query and counted by length in `toAdminCourseListRow` (pure reshape); the
  // enrollment count rides the `_count` aggregate.
  // -------------------------------------------------------------------------

  async listForAdminList(): Promise<AdminCourseListRow[]> {
    const rows = await prisma.course.findMany({
      select: ADMIN_LIST_SELECT,
      orderBy: { title: "asc" },
    });
    return rows.map(toAdminCourseListRow);
  },

  async listOwnedForAdminList(teacherId: string): Promise<AdminCourseListRow[]> {
    const rows = await prisma.course.findMany({
      where: { teacherId },
      select: ADMIN_LIST_SELECT,
      orderBy: { title: "asc" },
    });
    return rows.map(toAdminCourseListRow);
  },

  // -------------------------------------------------------------------------
  // T2/T3/T4 — CourseWriteStore: admin-direct course authoring (create/edit/
  // delete). Implemented on the same `courseStore` object (structurally
  // satisfies both CourseStore and CourseWriteStore) rather than a separate
  // exported const, since it is the same underlying `prisma.course` table.
  // -------------------------------------------------------------------------

  async createCourse(data: CreateCourseData): Promise<{ id: string; slug: string }> {
    // Let a P2002 unique-violation (`slug`) throw — create-course-core
    // catches it via isUniqueViolation and retries with the next suffix.
    return prisma.course.create({
      data: {
        title: data.title,
        description: data.description ?? null,
        slug: data.slug,
        teacherId: data.teacherId,
        accessType: data.accessType,
        durationDays: data.durationDays ?? null,
        watchTimeCapHours: data.watchTimeCapHours ?? null,
      },
      select: { id: true, slug: true },
    });
  },

  async findById(id: string): Promise<CourseRow | null> {
    const row = await prisma.course.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        description: true,
        slug: true,
        thumbnailUrl: true,
        priceTHB: true,
        teacherId: true,
        accessType: true,
        durationDays: true,
        watchTimeCapHours: true,
        published: true,
      },
    });
    return row as CourseRow | null;
  },

  async updateMeta(id: string, patch: CourseMetaPatch): Promise<void> {
    // Allowlist the writable columns explicitly rather than spreading the
    // client-supplied patch: `prisma.course.update`'s `data` also accepts
    // `teacherId` and nested relation writes (e.g. `enrollments`), so passing
    // the raw patch would let a crafted request reach fields the editor never
    // exposes. Prisma ignores `undefined`, preserving partial-update semantics.
    await prisma.course.update({
      where: { id },
      data: {
        title: patch.title,
        description: patch.description,
        slug: patch.slug,
        thumbnailUrl: patch.thumbnailUrl,
        priceTHB: patch.priceTHB,
        accessType: patch.accessType,
        durationDays: patch.durationDays,
        watchTimeCapHours: patch.watchTimeCapHours,
      },
    });
  },

  async deleteCourse(id: string): Promise<void> {
    await prisma.course.delete({ where: { id } });
  },

  async countEnrollments(id: string): Promise<number> {
    return prisma.enrollment.count({ where: { courseId: id } });
  },

  // -------------------------------------------------------------------------
  // F11 — CoursePublishStore: publish/draft toggle. Kept structurally on the
  // same `courseStore` object (same reasoning as CourseWriteStore above).
  // -------------------------------------------------------------------------

  async setCoursePublished(id: string, published: boolean): Promise<void> {
    await prisma.course.update({
      where: { id },
      data: { published },
    });
  },
} satisfies CourseStore & CourseWriteStore & CoursePublishStore & AdminCourseListStore;

// ---------------------------------------------------------------------------
// Prisma-backed EnrollmentWriteStore — insert (enroll) + deleteMany (revoke).
// ---------------------------------------------------------------------------

export const enrollmentWriteStore = {
  async create(
    userId: string,
    courseId: string,
    terms: { watchCapSeconds: number | null; expiresAt: Date | null },
  ): Promise<void> {
    // Let a P2002 unique-violation ([userId,courseId]) throw — the calling
    // action catches it and maps it to an "already enrolled" outcome.
    await prisma.enrollment.create({
      data: {
        userId,
        courseId,
        watchCapSeconds: terms.watchCapSeconds,
        expiresAt: terms.expiresAt,
      },
    });
  },

  async deleteByUserCourse(userId: string, courseId: string): Promise<number> {
    const result = await prisma.enrollment.deleteMany({
      where: { userId, courseId },
    });
    return result.count;
  },
} satisfies EnrollmentWriteStore;

// ---------------------------------------------------------------------------
// Prisma-backed UserSearchStore — student search for the enroll UI.
// ---------------------------------------------------------------------------

export const userStore = {
  search(query: string, limit = 20) {
    return prisma.user.findMany({
      where: {
        OR: [
          { name: { contains: query, mode: "insensitive" } },
          { email: { contains: query, mode: "insensitive" } },
        ],
      },
      select: { id: true, name: true, email: true },
      take: limit,
      orderBy: { name: "asc" },
    });
  },

  // T3 — assignable-teacher picker for the admin create-course form. Anyone
  // who could end up as a course's teacherId (teacher or admin — D2 lets an
  // admin assign the course to themself too) is offered.
  listTeachers() {
    return prisma.user.findMany({
      where: { role: { in: ["teacher", "admin"] } },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    });
  },
} satisfies UserSearchStore & TeacherListStore;

// ---------------------------------------------------------------------------
// Prisma-backed LeaseListStore — active playback leases for the force-release UI.
// ---------------------------------------------------------------------------

export const leaseListStore = {
  async list(): Promise<LeaseRow[]> {
    const rows = await prisma.playbackLease.findMany({
      select: {
        userId: true,
        lastSeenAt: true,
        user: { select: { name: true, email: true } },
      },
      orderBy: { lastSeenAt: "asc" },
    });
    return rows.map(
      (r: {
        userId: string;
        lastSeenAt: Date;
        user: { name: string; email: string };
      }) => ({
        userId: r.userId,
        name: r.user.name,
        email: r.user.email,
        lastSeenAt: r.lastSeenAt,
      }),
    );
  },
} satisfies LeaseListStore;

// ---------------------------------------------------------------------------
// Prisma/Better-Auth-backed UserProvisionStore — T4 admin-direct registration.
//
// CRITICAL (security): auth.api.createUser is called with NO `headers` key.
// Reading the plugin's handler (node_modules/better-auth/dist/plugins/admin/
// routes.mjs createUser): `if (!session && (ctx.request || ctx.headers))
// throw ctx.error("UNAUTHORIZED")` — a call with neither `headers` nor
// `request` skips both the session lookup and the `user:create` permission
// check entirely, i.e. it is a trusted server-to-server call. It also mints
// no session and sets no Set-Cookie, so the calling admin's own session
// cookie is never swapped for the new student's. Do NOT forward request
// headers here.
// ---------------------------------------------------------------------------

const DUPLICATE_EMAIL_CODE = "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL";

function isDuplicateEmailError(err: unknown): boolean {
  if (err && typeof err === "object" && "body" in err) {
    const body = (err as { body?: unknown }).body;
    if (body && typeof body === "object" && "code" in body) {
      if ((body as { code?: unknown }).code === DUPLICATE_EMAIL_CODE) return true;
    }
  }
  // Defensive fallback: message match, in case the shape ever changes.
  const message = err instanceof Error ? err.message : String(err);
  return /already exists/i.test(message) && /email/i.test(message);
}

// ---------------------------------------------------------------------------
// Prisma-backed EnrollmentListStore — user-first revoke roster (A2 scoping:
// admin sees all, teacher sees only owned-course enrollments via SQL filter).
// ---------------------------------------------------------------------------

export const enrollmentListStore = {
  async listAllForUser(userId: string): Promise<EnrolledCourseRow[]> {
    const rows = await prisma.enrollment.findMany({
      where: { userId },
      select: { courseId: true, expiresAt: true, course: { select: { title: true } } },
      orderBy: { course: { title: "asc" } },
    });
    return rows.map((r: { courseId: string; expiresAt: Date | null; course: { title: string } }) => ({
      courseId: r.courseId,
      courseTitle: r.course.title,
      expiresAt: r.expiresAt,
    }));
  },

  async listOwnedForUser(userId: string, teacherId: string): Promise<EnrolledCourseRow[]> {
    const rows = await prisma.enrollment.findMany({
      where: { userId, course: { teacherId } }, // SQL owner filter — no leak, no over-fetch
      select: { courseId: true, expiresAt: true, course: { select: { title: true } } },
      orderBy: { course: { title: "asc" } },
    });
    return rows.map((r: { courseId: string; expiresAt: Date | null; course: { title: string } }) => ({
      courseId: r.courseId,
      courseTitle: r.course.title,
      expiresAt: r.expiresAt,
    }));
  },

  // -------------------------------------------------------------------------
  // F3 — CourseRosterListStore: every enrollment in a course, joined to the
  // enrolled user's name/email. No teacher-exclusion here — that filter is
  // pure decision logic and lives in course-roster-core.ts, kept testable
  // in memory instead of baked into the query. Implemented on the same
  // `enrollmentListStore` object (structurally satisfies both
  // EnrollmentListStore and CourseRosterListStore) since it is the same
  // underlying `prisma.enrollment` table, mirroring the join+reshape pattern
  // used by leaseListStore.list above.
  // -------------------------------------------------------------------------

  async listStudentsInCourse(courseId: string): Promise<CourseStudentRow[]> {
    const rows = await prisma.enrollment.findMany({
      where: { courseId },
      select: {
        userId: true,
        createdAt: true,
        expiresAt: true,
        watchSecondsUsed: true,
        watchCapSeconds: true,
        user: { select: { name: true, email: true } },
      },
    });
    return rows.map(
      (r: {
        userId: string;
        createdAt: Date;
        expiresAt: Date | null;
        watchSecondsUsed: number;
        watchCapSeconds: number | null;
        user: { name: string; email: string };
      }) => ({
        userId: r.userId,
        name: r.user.name,
        email: r.user.email,
        enrolledAt: r.createdAt,
        expiresAt: r.expiresAt,
        watchSecondsUsed: r.watchSecondsUsed,
        watchCapSeconds: r.watchCapSeconds,
      }),
    );
  },
} satisfies EnrollmentListStore & CourseRosterListStore;

// ---------------------------------------------------------------------------
// T5 — Prisma-backed ContentNodeStore: admin course-tree authoring (sections
// + lessons). Each method a single prisma statement, except reorderSwap
// (CQ2), which uses prisma.$transaction so a mid-swap failure can never leave
// both rows with the same order.
// ---------------------------------------------------------------------------

export const nodeStore = {
  async findNode(nodeId: string): Promise<NodeRow | null> {
    const row = await prisma.contentNode.findUnique({
      where: { id: nodeId },
      select: { id: true, courseId: true, parentId: true, type: true },
    });
    return row as NodeRow | null;
  },

  async listSiblings(courseId: string, parentId: string | null): Promise<SiblingRow[]> {
    return prisma.contentNode.findMany({
      where: { courseId, parentId },
      select: { id: true, order: true },
    });
  },

  async createNode(data: CreateNodeData): Promise<{ id: string }> {
    return prisma.contentNode.create({
      data: {
        courseId: data.courseId,
        parentId: data.parentId,
        type: data.type,
        title: data.title,
        order: data.order,
        bunnyVideoId: data.bunnyVideoId ?? null,
      },
      select: { id: true },
    });
  },

  async renameNode(nodeId: string, title: string): Promise<void> {
    await prisma.contentNode.update({
      where: { id: nodeId },
      data: { title },
    });
  },

  async deleteNode(nodeId: string): Promise<void> {
    // DB cascade (ContentNode parent -> children, onDelete: Cascade) wipes a
    // section's lessons for free.
    await prisma.contentNode.delete({ where: { id: nodeId } });
  },

  async reorderSwap(
    a: { id: string; order: number },
    b: { id: string; order: number },
  ): Promise<void> {
    await prisma.$transaction([
      prisma.contentNode.update({ where: { id: a.id }, data: { order: a.order } }),
      prisma.contentNode.update({ where: { id: b.id }, data: { order: b.order } }),
    ]);
  },

  // -------------------------------------------------------------------------
  // T4 (PR-3A) — LessonVideoStore: attach/update a lesson's Bunny video
  // fields. Implemented on the same `nodeStore` object (structurally
  // satisfies both ContentNodeStore and LessonVideoStore) since it is the
  // same underlying `prisma.contentNode` table.
  // -------------------------------------------------------------------------

  async setBunnyGuid(nodeId: string, bunnyVideoId: string): Promise<void> {
    await prisma.contentNode.update({
      where: { id: nodeId },
      data: { bunnyVideoId },
    });
  },

  async setBunnyStatus(nodeId: string, bunnyStatus: LessonVideoStatus): Promise<void> {
    await prisma.contentNode.update({
      where: { id: nodeId },
      data: { bunnyStatus },
    });
  },

  async backfillDuration(nodeId: string, durationSeconds: number): Promise<void> {
    await prisma.contentNode.update({
      where: { id: nodeId },
      data: { durationSeconds },
    });
  },

  async setUploadDeadline(nodeId: string, expiresAt: Date): Promise<void> {
    await prisma.contentNode.update({
      where: { id: nodeId },
      data: { bunnyUploadExpiresAt: expiresAt },
    });
  },

  async clearVideo(nodeId: string): Promise<void> {
    await prisma.contentNode.update({
      where: { id: nodeId },
      data: { bunnyVideoId: null, bunnyStatus: null },
    });
  },

  async getVideoRef(nodeId: string): Promise<LessonVideoRef | null> {
    const row = await prisma.contentNode.findUnique({
      where: { id: nodeId },
      select: {
        courseId: true,
        type: true,
        bunnyVideoId: true,
        bunnyStatus: true,
        bunnyUploadExpiresAt: true,
      },
    });
    return row as LessonVideoRef | null;
  },

  // -------------------------------------------------------------------------
  // T3 (PR-3B) — VideoCleanupStore: enumerate the Bunny guid(s) a node-delete
  // should also clean up. The tree is one level deep (sections have
  // parentId:null, lessons have parentId = section.id), so a single query
  // covers both "delete a lesson directly" (id === nodeId) and "delete a
  // section" (parentId === nodeId, its child lessons).
  // -------------------------------------------------------------------------

  async listDescendantVideoGuids(nodeId: string): Promise<string[]> {
    const rows = await prisma.contentNode.findMany({
      where: { OR: [{ id: nodeId }, { parentId: nodeId }], bunnyVideoId: { not: null } },
      select: { bunnyVideoId: true },
    });
    return rows
      .map((r: { bunnyVideoId: string | null }) => r.bunnyVideoId)
      .filter((g: string | null): g is string => g !== null);
  },

  // -------------------------------------------------------------------------
  // T4 (PR-3B) — VideoCleanupStore: enumerate every Bunny guid under a whole
  // course, for best-effort cleanup before a course delete cascades away its
  // content nodes.
  // -------------------------------------------------------------------------

  async listCourseVideoGuids(courseId: string): Promise<string[]> {
    const rows = await prisma.contentNode.findMany({
      where: { courseId, bunnyVideoId: { not: null } },
      select: { bunnyVideoId: true },
    });
    return rows
      .map((r: { bunnyVideoId: string | null }) => r.bunnyVideoId)
      .filter((g: string | null): g is string => g !== null);
  },

  // -------------------------------------------------------------------------
  // F11 — NodePublishStore: publish/draft toggle for a lesson (or, generically,
  // any ContentNode). Kept structurally on the same `nodeStore` object (same
  // reasoning as LessonVideoStore above).
  // -------------------------------------------------------------------------

  async setNodePublished(nodeId: string, published: boolean): Promise<void> {
    await prisma.contentNode.update({
      where: { id: nodeId },
      data: { published },
    });
  },
} satisfies ContentNodeStore & LessonVideoStore & VideoCleanupStore & NodePublishStore;

export const userProvisionStore = {
  async createStudent({ email, name, password }): Promise<CreateStudentResult> {
    try {
      const res = await auth.api.createUser({
        body: {
          email,
          name,
          password,
          // Better Auth's createUser `role` param type is derived from
          // AdminOptions["roles"] (a custom ac/permissions map), which we
          // don't configure — so its static type is stuck at "user" |
          // "admin" even though the runtime body schema accepts any string
          // and our admin() plugin is configured with defaultRole: "student".
          // This cast is a known type-inference gap, not a runtime risk.
          role: "student" as "admin" | "user",
        },
      });

      // D6: arm the force-change flag on every admin-direct registration.
      // Best-effort — a failed arm must not fail account creation (the
      // account already exists at this point).
      try {
        await prisma.user.update({
          where: { id: res.user.id },
          data: { mustChangePassword: true },
        });
      } catch (err) {
        console.warn("createStudent: failed to arm mustChangePassword", err);
      }

      return { ok: true, userId: res.user.id };
    } catch (err) {
      if (isDuplicateEmailError(err)) {
        return { ok: false, reason: "email_in_use" };
      }
      throw err; // never leak an unexpected error as email_in_use
    }
  },
} satisfies UserProvisionStore;

// ---------------------------------------------------------------------------
// ST-3 — Prisma/Better-Auth-backed PasswordResetStore: admin-gated password
// reset (D2) + re-arm mustChangePassword (D6).
//
// CRITICAL (security): unlike createUser, auth.api.setUserPassword goes
// through adminMiddleware, which REQUIRES a session (getSessionFromCtx(ctx);
// if (!session) throw UNAUTHORIZED) — there is no headerless bypass. So we
// forward the admin's own request headers (verified: it mints no session and
// sets no cookie, so the admin's own session cookie is never swapped for the
// target student's). The default `admin` role holds the `user:set-password`
// permission, so an admin session passes the endpoint's permission check.
// ---------------------------------------------------------------------------

export const passwordResetStore = {
  async resetPassword(userId: string, newPassword: string): Promise<void> {
    await auth.api.setUserPassword({ body: { newPassword, userId }, headers: await headers() });
    // Re-arm the force-change flag — setUserPassword only rewrites the hash.
    await prisma.user.update({ where: { id: userId }, data: { mustChangePassword: true } });
  },
} satisfies PasswordResetStore;

// ---------------------------------------------------------------------------
// Chapter creation tool PR-A (T2) — Prisma-backed ChapterStore: in-video
// Chapter marker authoring (startSeconds + title per lesson node). Each method
// a single prisma statement. Mirrors the nodeStore idiom above.
// ---------------------------------------------------------------------------

export const chapterStore = {
  async findChapterById(id: string): Promise<ChapterRow | null> {
    const row = await prisma.chapter.findUnique({
      where: { id },
      select: { id: true, lessonId: true, startSeconds: true, title: true },
    });
    return row as ChapterRow | null;
  },

  listByLesson(lessonId: string): Promise<ChapterRow[]> {
    return prisma.chapter.findMany({
      where: { lessonId },
      select: { id: true, lessonId: true, startSeconds: true, title: true },
      orderBy: { startSeconds: "asc" },
    });
  },

  createChapter(data: CreateChapterData): Promise<{ id: string }> {
    // Let a P2002 unique-violation (@@unique([lessonId,startSeconds])) throw —
    // chapter-core's createChapter catches it via isUniqueViolation and maps it
    // to "duplicate_second". Deliberately NOT caught here (ER1).
    return prisma.chapter.create({ data, select: { id: true } });
  },

  async updateTitle(id: string, title: string): Promise<void> {
    // Title-only edit — no unique constraint involved.
    await prisma.chapter.update({ where: { id }, data: { title } });
  },

  async moveChapter(id: string, startSeconds: number): Promise<void> {
    // Let a P2002 unique-violation (@@unique([lessonId,startSeconds])) throw —
    // chapter-core's moveChapter maps it to "duplicate_second". NOT caught here.
    await prisma.chapter.update({ where: { id }, data: { startSeconds } });
  },

  async deleteChapter(id: string): Promise<void> {
    await prisma.chapter.delete({ where: { id } });
  },
} satisfies ChapterStore;

// ---------------------------------------------------------------------------
// Chapter creation tool PR-A (T2) — Prisma-backed LessonLookupStore: the
// minimal lesson row (courseId/type/durationSeconds) chapter-core needs for the
// ownership probe + ER2 duration bound. Kept a dedicated one-purpose const
// (like leaseListStore) rather than folded into nodeStore: it is a distinct
// read shape (LessonForChapterRow) and a distinct seam consumed only by
// chapter-core.
// ---------------------------------------------------------------------------

export const lessonLookupStore = {
  async findLessonForChapter(lessonId: string): Promise<LessonForChapterRow | null> {
    const row = await prisma.contentNode.findUnique({
      where: { id: lessonId },
      select: { id: true, courseId: true, type: true, durationSeconds: true },
    });
    return row as LessonForChapterRow | null;
  },
} satisfies LessonLookupStore;
