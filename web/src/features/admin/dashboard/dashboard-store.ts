// Prisma-backed DashboardStore — the data-access seam for the admin
// dashboard. Mirrors the established store pattern (admin/stores.ts): each
// method is a SINGLE prisma statement, scoped by DashboardScope (admin -> no
// teacher filter; teacher -> filtered through Course.teacherId). No Prisma
// row ever escapes a method — every return is mapped to a plain shape.

import "server-only";

import { prisma } from "@/shared/db/client";
import type { DashboardScope } from "./types";

// ---------------------------------------------------------------------------
// Read shapes returned by the store (plain data, no Prisma types escape).
// ---------------------------------------------------------------------------

export interface LiveNowRow {
  userId: string;
  name: string;
  lastSeenAt: Date;
}

export interface ErroredVideoRow {
  id: string;
  title: string;
  courseId: string;
}

export interface CappedEnrollmentRow {
  id: string;
  studentName: string;
  courseTitle: string;
  watchSecondsUsed: number;
  watchCapSeconds: number;
}

export interface ExpiringEnrollmentRow {
  id: string;
  studentName: string;
  courseTitle: string;
  expiresAt: Date;
}

export interface NeverLoggedInRow {
  id: string;
  name: string;
}

export interface DraftCourseRow {
  id: string;
  title: string;
}

/** Shared shape for both recent-enrollment and recent-completion rows. */
export interface RecentActivityRow {
  id: string;
  actorName: string;
  objectTitle: string;
  at: Date;
}

// ---------------------------------------------------------------------------
// Store interface (dependency-injection seam — dashboard-core.test.ts style
// pure functions never see this; dashboard-data.ts injects it, and tests
// inject an in-memory fake via `deps.store`).
// ---------------------------------------------------------------------------

export interface DashboardStore {
  countStudents(scope: DashboardScope): Promise<number>;
  countCourses(scope: DashboardScope): Promise<number>;
  countActiveEnrollments(scope: DashboardScope, now: Date): Promise<number>;
  listLiveNow(scope: DashboardScope, since: Date): Promise<LiveNowRow[]>;
  listErroredVideos(scope: DashboardScope, now: Date): Promise<ErroredVideoRow[]>;
  listCappedEnrollments(scope: DashboardScope): Promise<CappedEnrollmentRow[]>;
  listExpiringEnrollments(scope: DashboardScope, now: Date): Promise<ExpiringEnrollmentRow[]>;
  listNeverLoggedIn(scope: DashboardScope): Promise<NeverLoggedInRow[]>;
  listDraftCourses(scope: DashboardScope): Promise<DraftCourseRow[]>;
  listRecentEnrollments(scope: DashboardScope, limit: number): Promise<RecentActivityRow[]>;
  listRecentCompletions(scope: DashboardScope, limit: number): Promise<RecentActivityRow[]>;
}

// ---------------------------------------------------------------------------
// Scope -> Prisma `where` helpers. Kept tiny and local: admin gets `{}` (no
// filter), teacher gets the course-ownership filter, threaded through the
// relation each model needs to traverse to reach Course.teacherId.
// ---------------------------------------------------------------------------

function courseTeacherFilter(scope: DashboardScope) {
  return scope.isAdmin ? {} : { teacherId: scope.teacherId as string };
}

// ---------------------------------------------------------------------------
// Prisma-backed DashboardStore implementation.
// ---------------------------------------------------------------------------

export const dashboardStore = {
  async countStudents(scope: DashboardScope): Promise<number> {
    const rows = await prisma.enrollment.findMany({
      where: scope.isAdmin ? {} : { course: { teacherId: scope.teacherId as string } },
      select: { userId: true },
      distinct: ["userId"],
    });
    return rows.length;
  },

  countCourses(scope: DashboardScope): Promise<number> {
    return prisma.course.count({ where: courseTeacherFilter(scope) });
  },

  countActiveEnrollments(scope: DashboardScope, now: Date): Promise<number> {
    return prisma.enrollment.count({
      where: {
        ...(scope.isAdmin ? {} : { course: { teacherId: scope.teacherId as string } }),
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });
  },

  async listLiveNow(scope: DashboardScope, since: Date): Promise<LiveNowRow[]> {
    const rows = await prisma.playbackLease.findMany({
      where: {
        lastSeenAt: { gte: since },
        ...(scope.isAdmin
          ? {}
          : { user: { enrollments: { some: { course: { teacherId: scope.teacherId as string } } } } }),
      },
      select: { userId: true, lastSeenAt: true, user: { select: { name: true } } },
      orderBy: { lastSeenAt: "desc" },
    });
    return rows.map((r: { userId: string; lastSeenAt: Date; user: { name: string } }) => ({
      userId: r.userId,
      name: r.user.name,
      lastSeenAt: r.lastSeenAt,
    }));
  },

  async listErroredVideos(scope: DashboardScope, now: Date): Promise<ErroredVideoRow[]> {
    const rows = await prisma.contentNode.findMany({
      where: {
        type: "lesson",
        ...(scope.isAdmin ? {} : { course: { teacherId: scope.teacherId as string } }),
        OR: [{ bunnyStatus: "errored" }, { bunnyStatus: "uploading", bunnyUploadExpiresAt: { lt: now } }],
      },
      select: { id: true, title: true, courseId: true },
    });
    return rows;
  },

  async listCappedEnrollments(scope: DashboardScope): Promise<CappedEnrollmentRow[]> {
    const rows = await prisma.enrollment.findMany({
      where: {
        watchCapSeconds: { not: null },
        ...(scope.isAdmin ? {} : { course: { teacherId: scope.teacherId as string } }),
      },
      select: {
        id: true,
        watchSecondsUsed: true,
        watchCapSeconds: true,
        user: { select: { name: true } },
        course: { select: { title: true } },
      },
    });
    return rows.map(
      (r: {
        id: string;
        watchSecondsUsed: number;
        watchCapSeconds: number | null;
        user: { name: string };
        course: { title: string };
      }) => ({
        id: r.id,
        studentName: r.user.name,
        courseTitle: r.course.title,
        watchSecondsUsed: r.watchSecondsUsed,
        // Non-null by the `watchCapSeconds: { not: null }` filter above.
        watchCapSeconds: r.watchCapSeconds as number,
      }),
    );
  },

  async listExpiringEnrollments(scope: DashboardScope, now: Date): Promise<ExpiringEnrollmentRow[]> {
    const rows = await prisma.enrollment.findMany({
      where: {
        expiresAt: { not: null, gt: now },
        ...(scope.isAdmin ? {} : { course: { teacherId: scope.teacherId as string } }),
      },
      select: {
        id: true,
        expiresAt: true,
        user: { select: { name: true } },
        course: { select: { title: true } },
      },
    });
    return rows.map(
      (r: { id: string; expiresAt: Date | null; user: { name: string }; course: { title: string } }) => ({
        id: r.id,
        studentName: r.user.name,
        courseTitle: r.course.title,
        // Non-null by the `expiresAt: { not: null }` filter above.
        expiresAt: r.expiresAt as Date,
      }),
    );
  },

  async listNeverLoggedIn(scope: DashboardScope): Promise<NeverLoggedInRow[]> {
    const rows = await prisma.user.findMany({
      where: {
        mustChangePassword: true,
        ...(scope.isAdmin
          ? {}
          : { enrollments: { some: { course: { teacherId: scope.teacherId as string } } } }),
      },
      select: { id: true, name: true },
    });
    return rows;
  },

  listDraftCourses(scope: DashboardScope): Promise<DraftCourseRow[]> {
    return prisma.course.findMany({
      where: { published: false, ...courseTeacherFilter(scope) },
      select: { id: true, title: true },
    });
  },

  async listRecentEnrollments(scope: DashboardScope, limit: number): Promise<RecentActivityRow[]> {
    const rows = await prisma.enrollment.findMany({
      where: scope.isAdmin ? {} : { course: { teacherId: scope.teacherId as string } },
      select: {
        id: true,
        createdAt: true,
        user: { select: { name: true } },
        course: { select: { title: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.map(
      (r: { id: string; createdAt: Date; user: { name: string }; course: { title: string } }) => ({
        id: r.id,
        actorName: r.user.name,
        objectTitle: r.course.title,
        at: r.createdAt,
      }),
    );
  },

  async listRecentCompletions(scope: DashboardScope, limit: number): Promise<RecentActivityRow[]> {
    const rows = await prisma.lessonProgress.findMany({
      where: {
        completedAt: { not: null },
        ...(scope.isAdmin ? {} : { lesson: { course: { teacherId: scope.teacherId as string } } }),
      },
      select: {
        id: true,
        completedAt: true,
        enrollment: { select: { user: { select: { name: true } } } },
        lesson: { select: { title: true } },
      },
      orderBy: { completedAt: "desc" },
      take: limit,
    });
    return rows.map(
      (r: {
        id: string;
        completedAt: Date | null;
        enrollment: { user: { name: string } };
        lesson: { title: string };
      }) => ({
        id: r.id,
        actorName: r.enrollment.user.name,
        objectTitle: r.lesson.title,
        // Non-null by the `completedAt: { not: null }` filter above.
        at: r.completedAt as Date,
      }),
    );
  },
} satisfies DashboardStore;
