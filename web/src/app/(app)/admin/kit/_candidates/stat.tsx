/**
 * Stat card — explore zone candidate (CONSTRAINED).
 *
 * VERIFICATION: renders the REAL <StatStrip> AS-IS — no inline composition,
 * no redesign here. DESIGN.md's "stats should read quieter than the course
 * grid" hierarchy note is a Phase-4 (Pilot / dashboard) concern to be
 * surfaced there, once the stat strip sits next to a real course grid.
 */

import { StatStrip } from "@/features/dashboard/stat-strip";

export default function StatCandidates() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        แกนสำรวจ: ของจริงที่ใช้งานอยู่ — ลำดับความสำคัญ (ควรเบากว่ากริดคอร์ส)
        รอพิจารณาในเฟส Pilot/Dashboard
      </p>
      <StatStrip coursesInProgress={3} coursesCompleted={5} lessonsCompleted={42} />
    </div>
  );
}
