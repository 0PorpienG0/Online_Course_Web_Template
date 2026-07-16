import type { DashboardCourseView } from "./dashboard-course-view";
import type { DashboardStats } from "./enrolled-course";

// The dashboard's stat display, locked from the component board's "Overall"
// direction.
//
// The bet: three separate counters ask the learner to do arithmetic ("3 in
// progress, 2 done... out of how many?"). One honest composite figure —
// overall completion across every enrolled course, sum(completedCount) /
// sum(lessonCount) — answers the real question in one glance, backed by a
// hairline meter (not a chart: one static fill, no axes/series). The three
// raw counts stay, demoted to a small muted supporting row below.
//
// This also settles a standing DESIGN.md violation. DESIGN names the stat
// display the dashboard's TERTIARY element ("stats inform, they don't lead
// ... quieter — smaller values, muted labels — than the course cards"), but
// the previous strip rendered its values at `text-2xl`, exactly as loud as a
// card title. The headline number here is deliberately `text-xl` — smaller
// than a card title — and everything under it is muted support.
export function StatStrip({
  stats,
  courses,
}: {
  stats: DashboardStats;
  courses: DashboardCourseView[];
}) {
  const totalLessons = courses.reduce((sum, course) => sum + course.lessonCount, 0);
  const totalCompleted = courses.reduce((sum, course) => sum + course.completedCount, 0);
  const overallPercent = totalLessons === 0 ? 0 : Math.round((totalCompleted / totalLessons) * 100);

  return (
    <div className="max-w-sm rounded-lg border border-border bg-background p-4">
      <div className="flex items-baseline gap-2">
        <span className="font-heading text-xl font-semibold tabular-nums text-foreground">
          {overallPercent}%
        </span>
        <span className="text-xs text-muted-foreground">ความคืบหน้าโดยรวม</span>
      </div>

      <div
        role="progressbar"
        aria-valuenow={overallPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${overallPercent}%` }} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="tabular-nums">กำลังเรียน {stats.coursesInProgress} คอร์ส</span>
        <span className="tabular-nums">เรียนจบ {stats.coursesCompleted} คอร์ส</span>
        <span className="tabular-nums">เรียนจบ {stats.lessonsCompleted} บทเรียน</span>
      </div>
    </div>
  );
}
