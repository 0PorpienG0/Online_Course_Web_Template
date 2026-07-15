/**
 * EmptyState — explore zone, DECIDED.
 *
 * The ×3 shotgun (ก centered / ข left-inline / ค compact) has been resolved:
 * the human picked ก (centered), so it was promoted to the real
 * `shared/ui/empty-state.tsx` and ข + ค were deleted per the kit-board Q6
 * rule ("delete the losers in the same commit").
 *
 * This section is now VERIFICATION: it renders the REAL <EmptyState> across
 * the three shapes the product actually needs — with an action, without one
 * (the user is powerless → point at the tutor), and without a glyph.
 *
 * `DashboardEmptyState` still renders below as the already-shipped reference
 * build. It deliberately does NOT consume the new primitive yet: adopting it
 * changes a shipped dashboard visual, which belongs to the Phase 4 pilot.
 */

import { BookOpen, Users } from "lucide-react";

import { buttonVariants } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { DashboardEmptyState } from "@/features/dashboard/dashboard-empty-state";

function CandidateFrame({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2 rounded-md border border-border p-4">
      <p className="text-xs text-muted-foreground">{name}</p>
      {children}
    </div>
  );
}

export default function EmptyStateCandidates() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        ตัดสินใจแล้ว: เลือกแบบ ก (กึ่งกลาง) — ขึ้นเป็นคอมโพเนนต์จริงแล้ว ส่วน ข และ ค ถูกลบทิ้ง
        ด้านล่างคือของจริงในสามรูปแบบที่ผลิตภัณฑ์ใช้งาน
      </p>

      <CandidateFrame name="มีปุ่มให้ทำต่อ (with one action)">
        <EmptyState
          icon={Users}
          title="ยังไม่มีนักเรียนในรายชื่อ"
          description="เพิ่มนักเรียนคนแรกเพื่อเริ่มติดตามความคืบหน้า"
          action={
            <button type="button" className={buttonVariants({ variant: "default" })}>
              เพิ่มนักเรียน
            </button>
          }
        />
      </CandidateFrame>

      <CandidateFrame name="ผู้ใช้ทำอะไรไม่ได้ — ชี้ไปที่ผู้สอน (no action)">
        <EmptyState
          icon={BookOpen}
          title="ยังไม่มีคอร์สเรียน"
          description="ติดต่อผู้สอนเพื่อขอลงทะเบียนเรียน เมื่อได้รับสิทธิ์แล้วคอร์สจะแสดงที่นี่"
        />
      </CandidateFrame>

      <CandidateFrame name="ไม่มีไอคอน (glyph omitted)">
        <EmptyState
          title="ยังไม่มีบทเรียนในคอร์สนี้"
          description="ผู้สอนกำลังเตรียมเนื้อหา กลับมาดูใหม่ได้เร็ว ๆ นี้"
        />
      </CandidateFrame>

      <CandidateFrame name="ของจริงที่ใช้งานอยู่ (reference build) — DashboardEmptyState, ยังไม่ได้ย้ายมาใช้ primitive (เฟส 4)">
        <DashboardEmptyState isStaff={false} />
      </CandidateFrame>
    </div>
  );
}
