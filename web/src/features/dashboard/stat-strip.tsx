import type { DashboardStats } from "./enrolled-course";

// T5 — light stat strip: three plain counters, no charts. Props mirror
// `DashboardStats` exactly (deriveDashboardStats) so the page can spread it
// directly: <StatStrip {...deriveDashboardStats(courses)} />.
export function StatStrip({
  coursesInProgress,
  coursesCompleted,
  lessonsCompleted,
}: DashboardStats) {
  const stats = [
    { label: "Courses in progress", value: coursesInProgress },
    { label: "Courses completed", value: coursesCompleted },
    { label: "Lessons completed", value: lessonsCompleted },
  ];

  return (
    <dl className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-background">
      {stats.map((stat) => (
        <div key={stat.label} className="flex flex-col items-center gap-1 px-4 py-5 text-center">
          <dd className="text-2xl font-semibold tracking-tight">{stat.value}</dd>
          <dt className="text-xs text-muted-foreground">{stat.label}</dt>
        </div>
      ))}
    </dl>
  );
}
