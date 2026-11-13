/**
 * Progress rail — explore zone candidate.
 *
 * VERIFICATION: renders the REAL <OutlineProgressHeader> and REAL
 * <WatchBudgetSummary>, stacked as they appear on the course-home page —
 * no inline composition.
 */

import { OutlineProgressHeader } from "@/features/course-site/outline-progress-header";
import { WatchBudgetSummary } from "@/features/video-protect/watch-budget-summary";
import { kitFixtures } from "../_fixtures";

export default function ProgressCandidates() {
  return (
    <div className="max-w-sm space-y-4">
      <p className="text-sm text-muted-foreground">
        แกนสำรวจ: แถบความคืบหน้าเนื้อหา (content progress) เทียบกับงบเวลาดู
        (watch-time budget) — สองแท่งที่ไม่ใช่ตัวเดียวกัน
      </p>
      <div className="space-y-1.5">
        <OutlineProgressHeader completedCount={16} total={kitFixtures.lessonCount} />
      </div>
      <WatchBudgetSummary
        watchSecondsUsed={kitFixtures.durationUsedSeconds}
        watchCapSeconds={kitFixtures.durationCapSeconds}
      />
    </div>
  );
}
