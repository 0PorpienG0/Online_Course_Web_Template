import type { Metadata } from "next";

import { resolveIsStaff } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";
import { DashboardEmptyState } from "@/features/dashboard/dashboard-empty-state";
import { buildHomeModel } from "@/features/dashboard/home-model";
import { CoursesLibrary } from "@/features/dashboard/home/courses-library";
import { getMyCoursesCached } from "@/features/dashboard/my-courses-cached";

export const metadata: Metadata = {
  title: "My Courses",
};

// `/courses` = "My courses" (P20, in the N00 shell): the enrolled-only library
// of the current user's courses. Access is admin-assigned, not self-serve, so
// there is no catalog here — zero enrollments render the same closed-app empty
// state as the dashboard. The colour band sits behind the title; the toolbar
// (filter / sort / view) and the cards live in `CoursesLibrary`.
export default async function CoursesPage() {
  const { user } = await requireSession();
  const courses = await getMyCoursesCached(user.id);

  const { courses: cards, stats } = buildHomeModel(courses, new Date());
  const inProgress = cards.filter((c) => !c.expired && !c.finished).length;
  const summary = [
    `${cards.length} ${cards.length === 1 ? "course" : "courses"}`,
    `${inProgress} in progress`,
    `${stats.lessonsCompleted} of ${stats.totalLessons} lessons done`,
  ].join(" · ");

  return (
    <main className="relative isolate grid min-w-0 content-start gap-[18px] px-4 pt-6 pb-10 md:px-11 md:pt-[30px] md:pb-16">
      <div className="home-band home-band-short" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      <div data-reveal="in" className="contents">
        <header className="reveal-item text-white [text-shadow:0_1px_12px_rgb(10_20_60/0.18)]">
          <h1 className="text-[28px] leading-[1.25] font-semibold tracking-[-0.02em]">My courses</h1>
          {cards.length > 0 && <p className="mt-1 text-[13.5px] text-white/88 tabular-nums">{summary}</p>}
        </header>

        {cards.length === 0 ? (
          <div className="reveal-item">
            <DashboardEmptyState isStaff={await resolveIsStaff(user.id)} />
          </div>
        ) : (
          <CoursesLibrary cards={cards} />
        )}
      </div>
    </main>
  );
}
