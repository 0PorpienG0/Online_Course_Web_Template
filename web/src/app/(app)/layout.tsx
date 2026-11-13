import { resolveIsStaff } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";
import { buildHomeModel, formatShortDate } from "@/features/dashboard/home-model";
import { getMyCoursesCached } from "@/features/dashboard/my-courses-cached";
import { AppSidebar } from "@/features/sidebar/app-sidebar";
import { AppTopbar } from "@/features/sidebar/app-topbar";
import { TabBar } from "@/features/sidebar/tab-bar";

// This layout gates the whole (app) group: requireSession() redirects a
// logged-out visitor straight to bare /login (no returnTo — the app is fully
// closed, there is no deep-link-back requirement). Every page in this group
// is therefore auth-gated by construction, on top of whatever per-page gate
// it does itself (e.g. requireSession() again for a typed user, or a
// stacked enrollment/role check). That per-page call is not wasted work —
// requireSession is wrapped in React's cache(), so the layout and the page
// share a single session lookup for the request.
//
// Shell (N00): desktop = sidebar | (top bar over the page); phone = top bar,
// page, and a bottom tab bar. The learner's courses feed the top bar's search
// palette (cache()-shared with the dashboard, so `/` still queries once).
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireSession();
  const [isStaff, courses] = await Promise.all([
    resolveIsStaff(user.id),
    getMyCoursesCached(user.id),
  ]);
  // The palette's rows (N00): each course with its progress line and status,
  // plus the lesson to resume — all from the same pure model the dashboard uses.
  const model = buildHomeModel(courses, new Date());
  const searchCourses = model.courses.map((card) => ({
    slug: card.slug,
    title: card.title,
    expired: card.expired,
    line: card.expired
      ? card.endedOn
        ? `Access ended ${card.endedOn}`
        : "Access ended"
      : `${card.completedCount} of ${card.total} lessons`,
    status: card.expired ? "Ended" : card.finished ? "Done" : `${card.pct}%`,
  }));
  const resume = model.continue
    ? {
        lessonId: model.continue.lesson.id,
        title: model.continue.lesson.title,
        detail:
          model.continue.minutesLeft !== null
            ? `${model.continue.course.title} · ${model.continue.minutesLeft} min left`
            : model.continue.course.title,
      }
    : null;

  // The account card's Access row: the soonest end among live enrollments
  // (the one the learner should know about), else lifetime.
  const now = new Date();
  const ends = courses
    .map((course) => course.expiresAt)
    .filter((at): at is Date => at !== null && at.getTime() > now.getTime())
    .sort((a, b) => a.getTime() - b.getTime());
  const access = ends[0] ? `Until ${formatShortDate(ends[0])}` : "Lifetime access";

  return (
    <div className="flex min-h-full flex-1">
      <AppSidebar isStaff={isStaff} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopbar isStaff={isStaff} courses={searchCourses} resume={resume} access={access} />
        <div className="flex flex-1 flex-col">{children}</div>
        <TabBar isStaff={isStaff} />
      </div>
    </div>
  );
}
