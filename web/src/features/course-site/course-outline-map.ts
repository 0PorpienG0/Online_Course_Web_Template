/**
 * Pure mapper: Prisma course-tree rows -> the shared CourseOutline shape.
 *
 * No Prisma, no I/O — just shaping. See src/features/player/outline-core.ts
 * for the shared types this produces. Callers (the server-only loader) are
 * responsible for fetching rows; this module only reshapes them.
 */
import type { CourseOutline, OutlineLesson } from "@/features/player/outline-core";

import { hasRecordedVideo } from "./watch-render-core";

// Minimal row shapes the mapper consumes (a subset of the Prisma select).
export interface OutlineNodeRow {
  id: string;
  parentId: string | null;
  order: number;
  type: "container" | "lesson";
  title: string;
  durationSeconds: number | null;
  isPreview: boolean;
  bunnyVideoId: string | null; // T6 — null = title-only lesson, no video yet
  bunnyStatus: string | null; // PR-3A — playability gates on === 'finished'
  // F11 — per-lesson release control WITHIN a published course. An
  // unpublished lesson is dropped from the outline entirely (see
  // mapRowsToOutline below); containers are unaffected by this flag.
  published: boolean;
  lessonProgress: {
    positionSeconds: number;
    completedAt: Date | null;
    updatedAt: Date;
  }[]; // 0 or 1 element (unique per enrollment+lesson)
}

export interface OutlineCourseRow {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  contentNodes: OutlineNodeRow[]; // flat list, any order
}

function toOutlineLesson(row: OutlineNodeRow): OutlineLesson {
  const progressRow = row.lessonProgress[0];

  return {
    id: row.id,
    title: row.title,
    order: row.order,
    durationSeconds: row.durationSeconds,
    isPreview: row.isPreview,
    hasVideo: hasRecordedVideo(row.bunnyVideoId, row.bunnyStatus),
    progress: progressRow
      ? {
          positionSeconds: progressRow.positionSeconds,
          completed: progressRow.completedAt !== null,
          updatedAt: progressRow.updatedAt,
        }
      : {
          positionSeconds: 0,
          completed: false,
          updatedAt: null,
        },
  };
}

export function mapRowsToOutline(
  course: OutlineCourseRow,
  // F3 — a course owner/admin previewing their own draft content passes true to
  // keep unpublished lessons in the outline; students always get false (F11).
  includeUnpublished = false,
): CourseOutline {
  const byOrder = (a: { order: number }, b: { order: number }) =>
    a.order - b.order;

  const containers = course.contentNodes
    .filter((node) => node.type === "container")
    .sort(byOrder);

  const chapters = containers.map((container) => ({
    id: container.id,
    title: container.title,
    order: container.order,
    lessons: course.contentNodes
      .filter(
        (node) =>
          node.type === "lesson" &&
          node.parentId === container.id &&
          // F11 — unpublished lessons never reach a student's outline; F3 preview
          // opts back in.
          (includeUnpublished || node.published),
      )
      .sort(byOrder)
      .map(toOutlineLesson),
  }));

  return {
    courseId: course.id,
    slug: course.slug,
    title: course.title,
    description: course.description,
    chapters,
  };
}
