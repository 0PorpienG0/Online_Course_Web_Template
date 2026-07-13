import "server-only";

import { prisma } from "@/shared/db/client";
import { getVideoStatus } from "./bunny-stream";
import { applyExpiryFloor } from "./video-attach-core";
import type { AdminCourseTree, AdminLessonRow } from "./content-node-core";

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
    select: {
      id: true,
      parentId: true,
      order: true,
      title: true,
      bunnyVideoId: true,
      bunnyStatus: true,
      durationSeconds: true,
      bunnyUploadExpiresAt: true,
      published: true,
    },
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
          durationSeconds: lesson.durationSeconds,
          published: lesson.published,
        })),
    }));

  const now = new Date();
  const expiryById = new Map(nodes.map((n) => [n.id, n.bunnyUploadExpiresAt] as const));

  await reconcileNonTerminalLessons(sections, { now, expiryById });

  return { sections };
}

// T9 (PERF-A) — on-load reconcile for non-terminal lessons.
//
// Rationale (poll-first, D6): there is no Bunny webhook wired up, so a
// lesson's stored bunnyStatus can go stale the moment a transcode finishes
// while the teacher's tab is closed. Rather than wait for 3B's recurring
// poll cadence (which this task does NOT own — 3B owns automatic polling),
// every editor page-load gets a cheap opportunistic self-heal: re-fetch live
// status for any lesson still sitting in a NON-TERMINAL state
// ("uploading"/"processing") and persist+reflect the fresh value if it
// changed.
//
// PERF rule (locked): only query Bunny for lessons that are BOTH non-terminal
// AND have a guid. "finished", "errored", and null-status/no-guid lessons
// never change on their own, so querying them would be a pure wasted
// round-trip — skip them entirely. In the common case (nothing mid-upload)
// this function issues zero Bunny calls and zero writes.
//
// T7e — the raw Bunny status is floored through applyExpiryFloor before it is
// compared or persisted: a lesson still reported "uploading" by Bunny but
// past its `bunnyUploadExpiresAt` signature deadline is provably interrupted
// and gets floored to "errored". The skip-if-unchanged check below therefore
// compares against this FLOOR-RESOLVED status, not the raw Bunny status —
// comparing against the raw status would skip a still-"uploading" Bunny
// response for a past-deadline lesson (identical to the stored "uploading")
// and the lesson would never flip to "errored". Duration backfill stays
// gated on the raw `result.status === "finished"` (flooring never demotes a
// row that actually reached "finished").
async function reconcileNonTerminalLessons(
  sections: Array<{ lessons: AdminLessonRow[] }>,
  ctx: { now: Date; expiryById: Map<string, Date | null> },
): Promise<void> {
  const pending = sections.flatMap((section) =>
    section.lessons.filter(
      (lesson) =>
        lesson.bunnyVideoId !== null &&
        (lesson.bunnyStatus === "uploading" || lesson.bunnyStatus === "processing"),
    ),
  );

  if (pending.length === 0) {
    return;
  }

  await Promise.all(
    pending.map(async (lesson) => {
      // bunnyVideoId is narrowed non-null by the filter above.
      const guid = lesson.bunnyVideoId as string;
      const result = await getVideoStatus(guid);

      // Misconfigured (e.g. empty Bunny creds in dev/CI) or a transient Bunny
      // HTTP error: never throw — leave the stored status as-is so the tree
      // still renders.
      if (!result.ok) {
        return;
      }

      const resolved = applyExpiryFloor({
        bunnyStatus: result.status,
        storedStatus: lesson.bunnyStatus,
        expiresAt: ctx.expiryById.get(lesson.id) ?? null,
        now: ctx.now,
      });

      if (resolved === lesson.bunnyStatus) {
        return; // unchanged after flooring — no write
      }

      await prisma.contentNode.update({
        where: { id: lesson.id },
        data: {
          bunnyStatus: resolved,
          ...(result.status === "finished" && result.durationSeconds !== null
            ? { durationSeconds: result.durationSeconds }
            : {}),
        },
      });

      // Reflect the fresh value in-memory so the caller's tree is accurate
      // without a second load.
      lesson.bunnyStatus = resolved;
    }),
  );
}
