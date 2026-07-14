import Link from "next/link";
import { notFound } from "next/navigation";

import { CourseOutline } from "@/features/course-site/course-outline";
import { courseImageStyle } from "@/features/course-site/course-visuals";
import { getCourseOutline } from "@/features/course-site/get-course-outline";
import { OutlineProgressHeader } from "@/features/course-site/outline-progress-header";
import {
  deriveContinueAction,
  deriveOutlineSummary,
  flattenLessons,
  formatTotalDuration,
  sumKnownDurations,
} from "@/features/player/outline-core";
import { buttonVariants } from "@/shared/ui/button";
import { requireSession } from "@/features/auth/session-guard.server";
import { isCoursePreviewer } from "@/features/admin/resolve-previewer.server";
import { getActiveEnrollment } from "@/shared/auth/enrollment-guard";
import { enrollmentStore } from "@/features/video-protect/stores";
import { NoAccessCard } from "@/features/video-protect/no-access-card";
import { WatchBudgetSummary } from "@/features/video-protect/watch-budget-summary";
import { cn } from "@/shared/utils/cn";
import { prisma } from "@/shared/db/client";

// Lane E / T6 — gated course home. Chapter -> lesson accordion (enrolled-only),
// replacing the old public flat lesson list. Gate mirrors the watch page
// EXACTLY (src/app/(app)/watch/[lessonId]/page.tsx):
//   logged-out       -> /login (no returnTo — fully-closed app)
//   not enrolled/etc -> the same "No access yet" card + message map
//   enrolled (active) -> the real course-home: header + progress + outline

function CourseShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
      {children}
    </main>
  );
}

export default async function CourseDetailPage({
  params,
}: PageProps<"/courses/[slug]">) {
  const { slug } = await params;

  // Auth FIRST, before the course lookup below (mirrors the watch page). A
  // logged-out visitor bounces to /login regardless of whether `slug` is real
  // or made up — only once authenticated do we look it up and 404 on a bad
  // one. Ordering the lookup first would leak a logged-out enumeration oracle
  // (real slug -> /login redirect vs bogus slug -> 404).
  const { user } = await requireSession();

  const course = await prisma.course.findUnique({
    where: { slug },
    select: {
      id: true,
      title: true,
      description: true,
      slug: true,
      thumbnailUrl: true,
      published: true,
    },
  });
  if (!course) notFound();

  // F11 — a draft course is hidden from students entirely, even for
  // already-enrolled ones. Treat it identically to a nonexistent course (no
  // leak): same notFound() as a bad slug. F3 — its owner (or an admin) may
  // still PREVIEW it; when they do, unpublished lessons stay in the outline.
  const isPreviewer = course.published
    ? false
    : await isCoursePreviewer(user.id, course.id);
  if (!course.published && !isPreviewer) notFound();

  const access = await getActiveEnrollment(enrollmentStore, user.id, course.id);

  if (!access.ok) {
    return (
      <CourseShell>
        <NoAccessCard
          reason={access.reason}
          backHref="/courses"
          backLabel="Back to courses"
        />
      </CourseShell>
    );
  }

  const outline = await getCourseOutline(course.id, user.id, isPreviewer);
  if (!outline) notFound();

  const summary = deriveOutlineSummary(outline);
  const lessons = flattenLessons(outline);
  const continueAction = deriveContinueAction(outline);
  const courseTotal = formatTotalDuration(sumKnownDurations(lessons));

  return (
    <CourseShell>
      <Link
        href="/courses"
        className="text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        ← All courses
      </Link>

      <div
        className={cn(
          "mt-4 flex aspect-[3/1] items-center justify-center rounded-xl border border-border",
          !course.thumbnailUrl && "bg-secondary",
        )}
        style={courseImageStyle(course.slug, course.thumbnailUrl)}
      >
        {!course.thumbnailUrl && (
          <span aria-hidden className="text-5xl font-bold text-muted-foreground">
            {course.title.charAt(0)}
          </span>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight break-words min-w-0">{course.title}</h1>
        {continueAction.lessonId && (
          <Link
            href={`/watch/${continueAction.lessonId}`}
            className={cn(buttonVariants({ variant: "default" }))}
          >
            {continueAction.label}
          </Link>
        )}
      </div>
      {course.description && (
        <p className="mt-3 max-w-2xl text-muted-foreground">{course.description}</p>
      )}

      <div className="mt-6 space-y-2">
        <OutlineProgressHeader
          completedCount={summary.completedCount}
          total={summary.total}
          courseTotal={courseTotal}
        />
        {access.enrollment.expiresAt !== null && (
          <p className="text-xs text-muted-foreground">
            Access until {access.enrollment.expiresAt.toLocaleDateString()}
          </p>
        )}
        <WatchBudgetSummary
          watchSecondsUsed={access.enrollment.watchSecondsUsed}
          watchCapSeconds={access.enrollment.watchCapSeconds}
        />
      </div>

      <section className="mt-10">
        <h2 className="mb-4 text-lg font-semibold tracking-tight">
          Chapters{" "}
          <span className="text-sm font-normal text-muted-foreground">
            ({outline.chapters.length})
          </span>
        </h2>
        <CourseOutline outline={outline} mode="detail" />
      </section>
    </CourseShell>
  );
}
