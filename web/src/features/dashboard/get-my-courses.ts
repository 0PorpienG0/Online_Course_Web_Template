import "server-only";

import { prisma } from "@/shared/db/client";
import { mapRowsToOutline } from "@/features/course-site/course-outline-map";
import type { EnrolledCourse } from "./enrolled-course";

// Dashboard loader: one batched query for every course the user is enrolled
// in, mirroring get-course-outline's single-nested-query shape (no N+1 from
// looping getCourseOutline per course).
export async function getMyCourses(userId: string): Promise<EnrolledCourse[]> {
  const rows = await prisma.course.findMany({
    // F11 — a draft course (published=false) is hidden from students
    // entirely, even for already-enrolled ones, so it drops off this grid.
    where: { enrollments: { some: { userId } }, published: true },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      thumbnailUrl: true,
      contentNodes: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          parentId: true,
          order: true,
          type: true,
          title: true,
          durationSeconds: true,
          isPreview: true,
          bunnyVideoId: true, // T6 — feeds OutlineLesson.hasVideo
          bunnyStatus: true, // PR-3A — feeds OutlineLesson.hasVideo (finished gate)
          published: true, // F11 — lets mapRowsToOutline drop unpublished lessons
          lessonProgress: {
            // A lesson belongs to exactly one course, and an enrollment is
            // unique per (userId, courseId), so filtering by the enrollment's
            // userId alone returns exactly this user's progress for this
            // course — courseId isn't needed (and can't reference the parent
            // row in findMany). Mirrors get-course-outline semantics.
            where: { enrollment: { is: { userId } } },
            select: {
              positionSeconds: true,
              completedAt: true,
              updatedAt: true,
            },
          },
        },
      },
      // Unique per (userId, courseId) -> 0 or 1 row; the `where` scopes it to
      // this user's own enrollment (there's exactly one, since the outer
      // query already filters to courses this user is enrolled in).
      // F1 — expiresAt threads through so the card can render an expired
      // enrollment as a greyed, non-actionable card instead of a live one.
      enrollments: { where: { userId }, select: { createdAt: true, expiresAt: true } },
    },
  });

  return rows.map((row) => ({
    outline: mapRowsToOutline(row),
    thumbnailUrl: row.thumbnailUrl,
    // The outer `where` guarantees an enrollment row exists; fall back to
    // epoch only to keep this total in the (unreachable) absent case.
    enrolledAt: row.enrollments[0]?.createdAt ?? new Date(0),
    expiresAt: row.enrollments[0]?.expiresAt ?? null,
  }));
}
