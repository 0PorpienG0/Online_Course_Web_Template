import "server-only";

import { prisma } from "@/shared/db/client";
import type { AdminCourseTree } from "./content-node-core";

// T5-ui — admin editor tree loader: structure only, no per-user progress
// (contrast with the enrolled-student getCourseOutline in
// course-site/get-course-outline.ts, which nests LessonProgress per viewer —
// do NOT reuse that loader here). Single Prisma query: fetch every
// ContentNode for the course ordered by `order`, then split into sections
// (parentId null — the 2-level invariant guarantees these are always
// containers) with their lessons (parentId = section id) nested. Prisma's
// orderBy plus Array.filter (which preserves relative order) together keep
// both levels sorted by `order` without a second in-memory sort.
export async function getAdminCourseTree(courseId: string): Promise<AdminCourseTree> {
  const nodes = await prisma.contentNode.findMany({
    where: { courseId },
    select: { id: true, parentId: true, order: true, title: true, bunnyVideoId: true, bunnyStatus: true },
    orderBy: { order: "asc" },
  });

  const sections = nodes
    .filter((n) => n.parentId === null)
    .map((section) => ({
      id: section.id,
      title: section.title,
      order: section.order,
      lessons: nodes
        .filter((n) => n.parentId === section.id)
        .map((lesson) => ({
          id: lesson.id,
          title: lesson.title,
          order: lesson.order,
          bunnyVideoId: lesson.bunnyVideoId,
          bunnyStatus: lesson.bunnyStatus,
        })),
    }));

  return { sections };
}
