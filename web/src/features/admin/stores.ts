// Branch B (T2) — Prisma-backed admin stores. Structurally satisfies the
// store interfaces defined in ./types (RoleStore, CourseStore,
// EnrollmentWriteStore, UserSearchStore) so the "use server" admin actions
// can inject these without ever coupling to a concrete Prisma import
// themselves. Mirrors the pattern in src/features/video-protect/stores.ts:
// each method is a SINGLE prisma statement.

import "server-only";

import { prisma } from "@/shared/db/client";
import type {
  RoleStore,
  CourseStore,
  EnrollmentWriteStore,
  UserSearchStore,
  LeaseListStore,
  LeaseRow,
  Role,
  CoursePolicy,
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
} satisfies CourseStore;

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
} satisfies UserSearchStore;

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
