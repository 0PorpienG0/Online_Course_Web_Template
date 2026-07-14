import "server-only";

import { prisma } from "@/shared/db/client";
import { mapRowsToOutline } from "./course-outline-map";
import type { CourseOutline } from "@/features/player/outline-core";

// D4: single nested query — course tree + this user's progress in one round-trip.
export async function getCourseOutline(
  courseId: string,
  userId: string,
  // F3 — when a course owner/admin previews their own draft content, include the
  // course's unpublished lessons in the outline so they can navigate them.
  includeUnpublished = false,
): Promise<CourseOutline | null> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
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
            where: { enrollment: { is: { userId, courseId } } },
            select: {
              positionSeconds: true,
              completedAt: true,
              updatedAt: true,
            },
          },
        },
      },
    },
  });

  if (!course) {
    return null;
  }

  return mapRowsToOutline(course, includeUnpublished);
}
