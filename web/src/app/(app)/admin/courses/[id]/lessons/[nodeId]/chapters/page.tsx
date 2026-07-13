import Link from "next/link";
import { notFound } from "next/navigation";

import { getViewerRole } from "@/features/admin/viewer-role.server";
import { courseStore } from "@/features/admin/stores";
import { requireSession } from "@/features/auth/session-guard.server";
import { prisma } from "@/shared/db/client";
import { ChapterAuthoringPanel } from "@/features/admin/ui/chapter-authoring-panel";

// T6 (PR-B) — in-video chapter authoring surface for one lesson.
//
// Mirrors the admin course-editor page's guard shape (../../page.tsx): auth
// first, then a read-side ownership check — admin sees any course; a teacher
// who isn't this course's owner gets notFound() rather than being able to
// author chapters on someone else's course by guessing an id. The per-mutation
// gate inside the PR-A chapter actions (chapter-core.ts, manageCourse) is the
// real write boundary; this page adds the read-side scope + the not-ready
// gate below.
//
// Next 16: page props' `params` is a Promise and must be awaited (see
// node_modules/next/dist/docs/01-app/.../03-layouts-and-pages.md). Written to
// the inline async signature so it needs no generated PageProps global.
export default async function AdminLessonChaptersPage({
  params,
}: {
  params: Promise<{ id: string; nodeId: string }>;
}) {
  const { id, nodeId } = await params;

  const { user } = await requireSession();
  const role = await getViewerRole(user.id);

  const course = await courseStore.findById(id);
  if (!course) notFound();
  if (role !== "admin" && course.teacherId !== user.id) notFound();

  const lesson = await prisma.contentNode.findUnique({
    where: { id: nodeId },
    select: {
      id: true,
      courseId: true,
      type: true,
      title: true,
      durationSeconds: true,
      bunnyVideoId: true,
      bunnyStatus: true,
    },
  });

  // 404 if the node isn't a lesson or belongs to a different course.
  if (!lesson || lesson.type !== "lesson" || lesson.courseId !== course.id) {
    notFound();
  }

  const backLink = (
    <div className="mb-8">
      <Link
        href={`/admin/courses/${course.id}`}
        className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <span aria-hidden>←</span>
        <span className="truncate">Back to {course.title}</span>
      </Link>
    </div>
  );

  // D9 — not-ready guard. Chapters can only be authored against a finished
  // video (the authoring player mints/loads HLS and the playhead-capture is
  // meaningless without a real stream). Mirrors the watch page's coming-soon
  // treatment; the player is never mounted.
  const ready = lesson.bunnyVideoId !== null && lesson.bunnyStatus === "finished";
  if (!ready) {
    return (
      <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
        {backLink}
        <div
          className="rounded-xl border border-border bg-background p-8 text-center shadow-sm"
          data-testid="chapters-video-not-ready"
        >
          <h1 className="text-xl font-semibold tracking-tight">Video not ready</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Upload a video and wait for processing to finish before adding
            chapters to “{lesson.title}”.
          </p>
        </div>
      </section>
    );
  }

  const chapterRows = await prisma.chapter.findMany({
    where: { lessonId: nodeId },
    select: { id: true, startSeconds: true, title: true },
    orderBy: { startSeconds: "asc" },
  });

  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      {backLink}
      <div className="mb-8 space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight break-words">
          Edit chapters
        </h1>
        <p className="text-muted-foreground break-words">{lesson.title}</p>
      </div>
      <ChapterAuthoringPanel
        lessonId={lesson.id}
        durationSeconds={lesson.durationSeconds ?? 0}
        initialChapters={chapterRows}
        title={lesson.title}
      />
    </section>
  );
}
