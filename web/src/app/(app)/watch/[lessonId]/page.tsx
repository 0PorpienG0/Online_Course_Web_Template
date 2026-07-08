import Link from "next/link";
import { notFound } from "next/navigation";

import { CoursePlayer } from "@/features/player/course-player";
import { dbChaptersToProps } from "@/features/player/chapters";
import { maskedSampleId } from "@/features/player/identity";
import {
  deriveOutlineSummary,
  flattenLessons,
  formatTotalDuration,
  nextInFlattenedOrder,
  sumKnownDurations,
} from "@/features/player/outline-core";
import { requireSession } from "@/features/auth/session-guard.server";
import { CourseOutline } from "@/features/course-site/course-outline";
import { getCourseOutline } from "@/features/course-site/get-course-outline";
import { OutlineProgressHeader } from "@/features/course-site/outline-progress-header";
import { deriveWatchRender } from "@/features/course-site/watch-render-core";
import { getActiveEnrollment } from "@/shared/auth/enrollment-guard";
import { enrollmentStore } from "@/features/video-protect/stores";
import { NoAccessCard } from "@/features/video-protect/no-access-card";
import { prisma } from "@/shared/db/client";

// Lane E — gated watch route (E4). Auth runs BEFORE the lesson lookup/404
// (closed-app auth rework): a logged-out hit on ANY lessonId — real or
// bogus — bounces straight to /login (no returnTo). Checking auth first
// closes an enumeration oracle that the old lookup-then-auth order left
// open (a bad id 404'd even while logged out, letting a logged-out caller
// distinguish real ids from fake ones). Authenticated users still get a
// real 404 for a bad/orphan id. Three-way on access once authenticated:
//   logged-out         -> /login (requireSession, no returnTo)
//   bad/orphan lessonId -> notFound() (only reached once authenticated)
//   enrolled (active)   -> the real watermarked CoursePlayer, fed real identity
//   not enrolled / etc  -> a plain "no access" message (no buy flow — Phase 4)
//
// Integration has landed: this route renders the real <CoursePlayer> (Lane D
// watermark overlay + Lane C Bunny mint/heartbeat protection), no longer the
// PlayerMock stand-in. The gate is the same one Lane C's mintToken consumes:
// requireSession + the shared getActiveEnrollment (LE-1).

// Width-neutral: no max-w here. Each branch owns its own container width so
// the enrolled/success branch can go wide (two-column rail) while the
// no-access / 404 branches stay narrow, unchanged from before this refactor.
function WatchShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full flex-1 px-4 py-12 sm:px-6">
      {children}
    </main>
  );
}

export default async function WatchPage({
  params,
}: PageProps<"/watch/[lessonId]">) {
  const { lessonId } = await params;

  // Auth FIRST, before the lesson lookup below. A logged-out visitor bounces
  // to /login regardless of whether lessonId is real or made up — only once
  // authenticated do we look the id up and 404 on a bad one.
  const { user, session } = await requireSession();

  const lesson = await prisma.contentNode.findUnique({
    where: { id: lessonId },
    select: {
      title: true,
      type: true,
      courseId: true,
      bunnyVideoId: true, // T6 — null = title-only lesson, no video recorded yet
      bunnyStatus: true, // PR-3A — playability gates on === 'finished'
      course: { select: { title: true, slug: true } },
      chapters: {
        orderBy: { startSeconds: "asc" },
        select: { startSeconds: true, title: true },
      },
    },
  });
  if (!lesson || lesson.type !== "lesson") notFound();

  const access = await getActiveEnrollment(
    enrollmentStore,
    user.id,
    lesson.courseId,
  );

  if (!access.ok) {
    return (
      <WatchShell>
        <NoAccessCard
          reason={access.reason}
          backHref={`/courses/${lesson.course.slug}`}
          backLabel="Back to course"
        />
      </WatchShell>
    );
  }

  const backLink = (
    <div className="mb-4">
      <Link
        href={`/courses/${lesson.course.slug}`}
        className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <span aria-hidden>←</span>
        <span className="truncate">{lesson.course.title}</span>
      </Link>
    </div>
  );

  // T6 — enrolled but the lesson has no recorded video yet (PR-3 hasn't
  // uploaded to Bunny for it). Show a "coming soon" card instead of mounting
  // <CoursePlayer>, which would otherwise fire mint/heartbeat calls for a
  // video that doesn't exist. Order matters: this check runs AFTER the
  // enrollment gate above, so a non-enrolled viewer still sees NoAccessCard
  // first, never this message.
  if (
    deriveWatchRender({
      bunnyVideoId: lesson.bunnyVideoId,
      bunnyStatus: lesson.bunnyStatus,
    }) === "coming_soon"
  ) {
    return (
      <WatchShell>
        <div className="mx-auto max-w-md">
          {backLink}
          <div className="rounded-xl border border-border bg-background p-8 text-center shadow-sm">
            <h1 className="text-xl font-semibold tracking-tight">
              Coming soon
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This lesson isn&apos;t available yet — it hasn&apos;t been
              recorded.
            </p>
          </div>
        </div>
      </WatchShell>
    );
  }

  // Resume point + "up next" now come from LessonProgress (D5), not the
  // legacy Enrollment.lastPositionSeconds column (still in the schema but no
  // longer read). Reuse the shared getCourseOutline loader (D8) rather than
  // a lean next-only query — the same outline shape feeds the PR2 watch-page
  // sidebar, so loading it here keeps both call sites DRY.
  const outline = await getCourseOutline(lesson.courseId, user.id);

  // Flatten the outline once (E2/T3) for the resume-position lookup and the
  // sidebar-rail gate below. (nextInFlattenedOrder re-derives its own order
  // internally; that cost is negligible at course sizes.)
  const flat = outline ? flattenLessons(outline) : [];
  const initialPositionSeconds =
    flat.find((l) => l.id === lessonId)?.progress.positionSeconds ?? 0;
  const nextLessonId = outline
    ? nextInFlattenedOrder(outline, lessonId)
    : null;

  // Rail only makes sense with an outline of >=2 lessons — a single-lesson
  // course has nothing useful to browse, so it stays single-column (T3).
  const showRail = flat.length >= 2;
  const railOutline = showRail ? outline : null;
  const summary = railOutline ? deriveOutlineSummary(railOutline) : null;
  const courseTotal = railOutline
    ? formatTotalDuration(sumKnownDurations(flat))
    : null;

  const player = (
    <CoursePlayer
      lessonId={lessonId}
      name={user.name || user.email}
      email={user.email}
      maskedId={maskedSampleId(user.email)}
      seed={session.id}
      initialPositionSeconds={initialPositionSeconds}
      nextLessonId={nextLessonId}
      chapters={dbChaptersToProps(lesson.chapters)}
      title={lesson.title}
    />
  );

  // Enrolled and active -> the real player with the viewer's identity, plus
  // (when the course outline has enough lessons to be worth browsing) a
  // persistent sidebar rail with progress + the chapter/lesson outline.
  if (railOutline && summary) {
    return (
      <WatchShell>
        <div className="mx-auto max-w-6xl lg:flex lg:gap-8">
          <div className="lg:flex-1">
            {backLink}
            {player}
          </div>
          <div className="mt-8 lg:mt-0 lg:w-80 lg:shrink-0">
            <div className="space-y-6 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
              <div className="space-y-2">
                <OutlineProgressHeader
                  completedCount={summary.completedCount}
                  total={summary.total}
                  courseTotal={courseTotal}
                />
              </div>
              <CourseOutline
                outline={railOutline}
                mode="watch"
                currentLessonId={lessonId}
              />
            </div>
          </div>
        </div>
      </WatchShell>
    );
  }

  return (
    <WatchShell>
      <div className="mx-auto max-w-3xl">
        {backLink}
        {player}
      </div>
    </WatchShell>
  );
}
