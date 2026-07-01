import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CourseOutline } from "@/features/course-site/course-outline";
import { courseImageStyle } from "@/features/course-site/course-visuals";
import { getCourseOutline } from "@/features/course-site/get-course-outline";
import {
  deriveContinueAction,
  deriveOutlineSummary,
  flattenLessons,
  formatTotalDuration,
  sumKnownDurations,
} from "@/features/player/outline-core";
import { buttonVariants } from "@/shared/ui/button";
import { SiteFooter } from "@/features/marketing/site-footer";
import { SiteNav } from "@/features/marketing/site-nav";
import { sessionGuard } from "@/features/auth/session-guard.server";
import { getActiveEnrollment } from "@/shared/auth/enrollment-guard";
import { enrollmentStore } from "@/features/video-protect/stores";
import { cn } from "@/shared/utils/cn";
import { prisma } from "@/shared/db/client";

// Lane E / T6 — gated course home. Chapter -> lesson accordion (enrolled-only),
// replacing the old public flat lesson list. Gate mirrors the watch page
// EXACTLY (src/app/watch/[lessonId]/page.tsx):
//   logged-out       -> /login?returnTo=/courses/[slug]
//   not enrolled/etc -> the same "No access yet" card + message map
//   enrolled (active) -> the real course-home: header + progress + outline
const NO_ACCESS_MESSAGE: Record<"none" | "expired" | "capped", string> = {
  none: "You don't have access to this course yet.",
  expired: "Your access to this course has expired.",
  capped: "You've used up your watch time for this course.",
};

function CourseShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <SiteNav />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

export default async function CourseDetailPage({
  params,
}: PageProps<"/courses/[slug]">) {
  const { slug } = await params;

  const course = await prisma.course.findUnique({
    where: { slug },
    select: {
      id: true,
      title: true,
      description: true,
      slug: true,
      thumbnailUrl: true,
    },
  });
  if (!course) notFound();

  const guard = await sessionGuard();
  if (!guard.ok) {
    redirect(`/login?returnTo=${encodeURIComponent(`/courses/${slug}`)}`);
  }

  const access = await getActiveEnrollment(enrollmentStore, guard.user.id, course.id);

  if (!access.ok) {
    return (
      <CourseShell>
        <div className="mx-auto max-w-md rounded-xl border border-border bg-background p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold tracking-tight">No access yet</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {NO_ACCESS_MESSAGE[access.reason]}
          </p>
          <Link
            href="/courses"
            className={cn(buttonVariants({ variant: "outline" }), "mt-6")}
          >
            Back to courses
          </Link>
        </div>
      </CourseShell>
    );
  }

  const outline = await getCourseOutline(course.id, guard.user.id);
  if (!outline) notFound();

  const summary = deriveOutlineSummary(outline);
  const lessons = flattenLessons(outline);
  const continueAction = deriveContinueAction(outline);
  const courseTotal = formatTotalDuration(sumKnownDurations(lessons));
  const progressPct =
    summary.total > 0 ? Math.round((summary.completedCount / summary.total) * 100) : 0;

  return (
    <CourseShell>
      <Link
        href="/courses"
        className="text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        ← All courses
      </Link>

      <div
        className="mt-4 flex aspect-[3/1] items-center justify-center rounded-xl border border-border"
        style={courseImageStyle(course.slug, course.thumbnailUrl)}
      >
        {!course.thumbnailUrl && (
          <span aria-hidden className="text-5xl font-bold text-white/90 drop-shadow-sm">
            {course.title.charAt(0)}
          </span>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{course.title}</h1>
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
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            {summary.completedCount} / {summary.total} lessons
          </span>
          {courseTotal && <span>{courseTotal}</span>}
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        {access.enrollment.expiresAt !== null && (
          <p className="text-xs text-muted-foreground">
            Access until {access.enrollment.expiresAt.toLocaleDateString()}
          </p>
        )}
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
