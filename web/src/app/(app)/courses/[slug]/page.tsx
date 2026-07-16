import Link from "next/link";
import { notFound } from "next/navigation";

import { CourseHeader } from "@/features/course-site/course-home-header";
import { CourseProgressOutline } from "@/features/course-site/course-home-outline";
import { deriveCourseHomeView } from "@/features/course-site/course-home-view";
import { getCourseOutline } from "@/features/course-site/get-course-outline";
import { requireSession } from "@/features/auth/session-guard.server";
import { isCoursePreviewer } from "@/features/admin/resolve-previewer.server";
import { getActiveEnrollment } from "@/shared/auth/enrollment-guard";
import { enrollmentStore } from "@/features/video-protect/stores";
import { NoAccessCard } from "@/features/video-protect/no-access-card";
import { WatchBudgetSummary } from "@/features/video-protect/watch-budget-summary";
import { prisma } from "@/shared/db/client";

// Lane E / T6 — gated course home. Chapter -> lesson accordion (enrolled-only),
// replacing the old public flat lesson list. Gate mirrors the watch page
// EXACTLY (src/app/(app)/watch/[lessonId]/page.tsx):
//   logged-out       -> /login (no returnTo — fully-closed app)
//   not enrolled/etc -> the same "No access yet" card + message map
//   enrolled (active) -> the real course-home: header + progress + outline
//
// Redesign Phase 5: the header + lesson outline are the LOCKED course-home
// components (features/course-site/course-home-header · course-home-outline),
// picked off the kit/course board (icon-row header + card-per-chapter outline).
// They render Thai-first off the shared course-home view-model. The watch-time
// budget + expiry block below is left as-is: its redesign (the WatchBudget
// language) is still open and owned by the video-protect lane, so the header
// defers its access group rather than duplicate that fact.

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

  // One derive feeds both locked components. `expiresAt: null` keeps the
  // header's access group off in production — expiry + the watch-time budget
  // still render in the standalone block below (video-protect lane), so the
  // header showing them too would duplicate the fact.
  const view = deriveCourseHomeView(
    {
      outline,
      thumbnailUrl: course.thumbnailUrl,
      expiresAt: null,
      watchSecondsUsed: access.enrollment.watchSecondsUsed,
      watchCapSeconds: access.enrollment.watchCapSeconds,
    },
    new Date(),
  );

  return (
    <CourseShell>
      <Link
        href="/courses"
        className="text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        ← All courses
      </Link>

      <div className="mt-4">
        <CourseHeader header={view.header} budget={null} />
      </div>

      {/* Access — expiry + watch-time budget. Owned by the video-protect lane;
          its redesign (the WatchBudget language) is still open, so this stays
          as-is and the header defers its access group until that pick lands. */}
      <div className="mt-6 space-y-2">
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

      <div className="mt-10">
        <CourseProgressOutline chapters={view.chapters} />
      </div>
    </CourseShell>
  );
}
