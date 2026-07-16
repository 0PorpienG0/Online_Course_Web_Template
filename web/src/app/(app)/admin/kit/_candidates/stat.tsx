/**
 * Stat card — explore zone candidate (CONSTRAINED).
 *
 * VERIFICATION: renders the REAL <StatStrip> AS-IS — no inline composition,
 * no redesign here.
 *
 * DESIGN.md's "stats should read quieter than the course grid" hierarchy note
 * was deferred to the dashboard pilot; it has since been settled there. The
 * strip now leads with one composite completion figure at a deliberately
 * modest size (smaller than a card title) and demotes the raw counts to a
 * muted supporting row, so this specimen shows the resolved hierarchy.
 */

import type { DashboardCourseView } from "@/features/dashboard/dashboard-course-view";
import { StatStrip } from "@/features/dashboard/stat-strip";

// The strip derives its headline figure from the courses themselves
// (sum completed / sum lessons), so these specimens carry only the two fields
// it reads. Totals are kept coherent with the counters below: 46 of 63
// lessons done across 4 courses -> 73%, of which 3 are in progress and 1 is
// finished.
function courseView(
  slug: string,
  lessonCount: number,
  completedCount: number,
): DashboardCourseView {
  return {
    slug,
    title: slug,
    description: null,
    thumbnailUrl: null,
    isExpired: false,
    chapterCount: 1,
    lessonCount,
    completedCount,
    percentComplete: Math.round((completedCount / lessonCount) * 100),
    totalDurationLabel: null,
    nextUp: null,
  };
}

const COURSES: DashboardCourseView[] = [
  courseView("math", 24, 16),
  courseView("physics", 12, 8),
  courseView("chemistry", 15, 10),
  courseView("biology", 12, 12),
];

export default function StatCandidates() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        แกนสำรวจ: ของจริงที่ใช้งานอยู่ — ลำดับความสำคัญ (เบากว่ากริดคอร์ส)
      </p>
      <StatStrip
        stats={{ coursesInProgress: 3, coursesCompleted: 1, lessonsCompleted: 46 }}
        courses={COURSES}
      />
    </div>
  );
}
