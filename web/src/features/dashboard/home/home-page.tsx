import { TaughtCoursesSection } from "../taught-courses-section";
import { DashboardEmptyState } from "../dashboard-empty-state";
import { formatHomeDate, greetingFor, type HomeModel } from "../home-model";
import { ContinueCard } from "./continue-card";
import { HistoryCard } from "./history-card";
import { HomeCourseCard } from "./home-course-card";
import { HomeRowSection } from "./home-sections";
import { buildActivitySample } from "../home-sample";
import { HeatmapTile, MinutesTile, StreakGoalTile } from "./stat-tiles";

// The N00 home dashboard: a slanted colour band behind the greeting, a bento
// (Continue card + three activity tiles, sample data for now), then two horizontal rows —
// "Continue where you left off" (courses, most recent first) and "Watch
// history" (lessons, newest first). Staff also see the courses they teach.
//
// The bento is marked `data-reveal="in"` on the server, so its entrance plays
// on load with no JavaScript; the rows below the fold reveal on scroll.
export function HomePage({
  model,
  name,
  now,
  isStaff,
  taught,
}: {
  model: HomeModel;
  name: string;
  now: Date;
  isStaff: boolean;
  taught: React.ComponentProps<typeof TaughtCoursesSection>["courses"];
}) {
  const firstName = name.split(/\s+/)[0] || name;
  const hasCourses = model.courses.length > 0;
  // Sample numbers until daily watch logs exist (see home-sample.ts).
  const sample = buildActivitySample(now);

  return (
    <main className="relative isolate grid min-w-0 content-start gap-[18px] px-4 pt-6 pb-10 md:px-11 md:pt-[30px] md:pb-16">
      <div className="home-band" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      <div data-reveal="in" className="contents">
        <header className="reveal-item text-white [text-shadow:0_1px_12px_rgb(10_20_60/0.18)]">
          <p className="mb-0.5 text-[13px] font-medium text-white/85">{formatHomeDate(now)}</p>
          <h1 className="text-[26px] leading-[1.3] font-semibold tracking-[-0.02em] md:text-[32px]">
            {greetingFor(now)}, {firstName}
          </h1>
        </header>

        {hasCourses ? (
          <div
            className={
              model.continue
                ? "grid grid-cols-1 gap-3.5 md:grid-cols-[minmax(0,1.08fr)_minmax(0,0.86fr)_minmax(0,1fr)] md:grid-rows-[auto_auto]"
                : // No live course to continue (e.g. every enrollment expired): just the tiles.
                  "grid grid-cols-1 gap-3.5 md:grid-cols-2 md:[&>*]:col-start-auto md:[&>*]:row-start-auto"
            }
          >
            {model.continue && <ContinueCard data={model.continue} />}
            <MinutesTile sample={sample} delay={2} />
            <HeatmapTile sample={sample} delay={3} />
            <StreakGoalTile sample={sample} delay={4} />
          </div>
        ) : (
          <div className="reveal-item">
            <DashboardEmptyState isStaff={isStaff} />
          </div>
        )}
      </div>

      {hasCourses && (
        <HomeRowSection
          title="Continue where you left off"
          subtitle="Most recently watched first"
          seeAll={{ href: "/courses", count: model.courses.length }}
          columns="courses"
        >
          {model.courses.map((card, i) => (
            <HomeCourseCard key={card.slug} card={card} delay={Math.min(i + 1, 6)} className="snap-start" />
          ))}
        </HomeRowSection>
      )}

      {model.history.length > 0 && (
        <HomeRowSection
          title="Watch history"
          subtitle="Lessons you watched, newest first"
          columns="history"
        >
          {model.history.map((item, i) => (
            <HistoryCard key={item.lessonId} item={item} now={now} delay={Math.min(i + 1, 6)} />
          ))}
        </HomeRowSection>
      )}

      <TaughtCoursesSection courses={taught} />
    </main>
  );
}
