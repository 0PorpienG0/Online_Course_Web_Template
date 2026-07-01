import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CoursePlayer } from "@/features/player/course-player";
import { dbChaptersToProps } from "@/features/player/chapters";
import { maskedSampleId } from "@/features/player/identity";
import { flattenLessons, nextInFlattenedOrder } from "@/features/player/outline-core";
import { SiteNav } from "@/features/marketing/site-nav";
import { sessionGuard } from "@/features/auth/session-guard.server";
import { getCourseOutline } from "@/features/course-site/get-course-outline";
import {
  getActiveEnrollment,
  type EnrollmentStore,
} from "@/shared/auth/enrollment-guard";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";
import { prisma } from "@/shared/db/client";

// Lane E — gated watch route (E4). Three-way on access:
//   logged-out        -> /login?returnTo=/watch/[lessonId] (and back after login)
//   enrolled (active)  -> the real watermarked CoursePlayer, fed real identity
//   not enrolled / etc -> a plain "no access" message (no buy flow — Phase 4)
//
// Integration has landed: this route renders the real <CoursePlayer> (Lane D
// watermark overlay + Lane C Bunny mint/heartbeat protection), no longer the
// PlayerMock stand-in. The gate is the same one Lane C's mintToken consumes:
// sessionGuard (B3) + the shared getActiveEnrollment (LE-1).

// Prisma-backed enrollment store for the pure getActiveEnrollment gate. The
// select projects exactly EnrollmentRow's shape.
const enrollmentStore: EnrollmentStore = {
  findByUserAndCourse: (userId, courseId) =>
    prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: {
        id: true,
        userId: true,
        courseId: true,
        watchSecondsUsed: true,
        watchCapSeconds: true,
        expiresAt: true,
      },
    }),
};

const NO_ACCESS_MESSAGE: Record<"none" | "expired" | "capped", string> = {
  none: "You don't have access to this course yet.",
  expired: "Your access to this course has expired.",
  capped: "You've used up your watch time for this course.",
};

function WatchShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <SiteNav />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
        {children}
      </main>
    </div>
  );
}

export default async function WatchPage({
  params,
}: PageProps<"/watch/[lessonId]">) {
  const { lessonId } = await params;

  // Resolve lesson -> course first (a bad/orphan lessonId is a 404, not a
  // login bounce — there is nothing to grant access to).
  const lesson = await prisma.contentNode.findUnique({
    where: { id: lessonId },
    select: {
      title: true,
      type: true,
      courseId: true,
      course: { select: { title: true, slug: true } },
      chapters: {
        orderBy: { startSeconds: "asc" },
        select: { startSeconds: true, title: true },
      },
    },
  });
  if (!lesson || lesson.type !== "lesson") notFound();

  // Logged-out -> login, then straight back here.
  const guard = await sessionGuard();
  if (!guard.ok) {
    redirect(`/login?returnTo=${encodeURIComponent(`/watch/${lessonId}`)}`);
  }

  const access = await getActiveEnrollment(
    enrollmentStore,
    guard.user.id,
    lesson.courseId,
  );

  if (!access.ok) {
    return (
      <WatchShell>
        <div className="mx-auto max-w-md rounded-xl border border-border bg-background p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold tracking-tight">No access yet</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {NO_ACCESS_MESSAGE[access.reason]}
          </p>
          <Link
            href={`/courses/${lesson.course.slug}`}
            className={cn(buttonVariants({ variant: "outline" }), "mt-6")}
          >
            Back to course
          </Link>
        </div>
      </WatchShell>
    );
  }

  // Resume point + "up next" now come from LessonProgress (D5), not the
  // legacy Enrollment.lastPositionSeconds column (still in the schema but no
  // longer read). Reuse the shared getCourseOutline loader (D8) rather than
  // a lean next-only query — the same outline shape feeds the PR2 watch-page
  // sidebar, so loading it here keeps both call sites DRY.
  const outline = await getCourseOutline(lesson.courseId, guard.user.id);
  const initialPositionSeconds = outline
    ? (flattenLessons(outline).find((l) => l.id === lessonId)?.progress
        .positionSeconds ?? 0)
    : 0;
  const nextLessonId = outline
    ? nextInFlattenedOrder(outline, lessonId)
    : null;

  // Enrolled and active -> the real player with the viewer's identity.
  return (
    <WatchShell>
      <div className="mb-4">
        <Link
          href={`/courses/${lesson.course.slug}`}
          className="text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          ← {lesson.course.title}
        </Link>
      </div>
      <CoursePlayer
        lessonId={lessonId}
        name={guard.user.name || guard.user.email}
        email={guard.user.email}
        maskedId={maskedSampleId(guard.user.email)}
        seed={guard.session.id}
        initialPositionSeconds={initialPositionSeconds}
        nextLessonId={nextLessonId}
        chapters={dbChaptersToProps(lesson.chapters)}
      />
    </WatchShell>
  );
}
