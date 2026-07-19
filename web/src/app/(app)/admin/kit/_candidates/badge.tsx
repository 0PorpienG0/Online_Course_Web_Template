/**
 * Badge — explore zone, DECIDED and since NARROWED.
 *
 * Shape (1ก, pill) and comfortable density (2ข) were resolved here and still
 * hold. The fill axis was later re-decided by the kit-board lock: the scale
 * collapsed from five variants to two INTENTS keyed to visual meaning, never
 * domain state. `neutral` is the 90% case and recedes; `accent` marks the rare
 * exception. success/warning/outline are gone — a status chip is not one of
 * DESIGN.md's four ember jobs, and three unused tinted variants were furniture.
 * Callers own the domain→intent mapping; the badge owns the look.
 */

import { Badge, type BadgeIntent } from "@/shared/ui/badge";

import { kitFixtures } from "../_fixtures";

const INTENTS: readonly BadgeIntent[] = ["neutral", "accent"] as const;

export default function BadgeCandidates() {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        ตัดสินใจแล้ว: คงรูปทรงแคปซูล (1ก) และความแน่นแบบโปร่ง (2ข) แกนการเติมสีถูกตัดเหลือสองเจตนา —
        กลาง(neutral) สำหรับกรณีทั่วไป และเน้น(accent) สำหรับข้อยกเว้นที่พบไม่บ่อย
      </p>

      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">เจตนาทั้งหมด</p>
        <div className="flex flex-wrap gap-2">
          {INTENTS.map((intent) => (
            <Badge key={intent} intent={intent}>
              {intent}
            </Badge>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">
          การใช้งานจริง — ความแน่นต้องมีที่ว่างพอสำหรับสระบน/ล่างของภาษาไทย
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge>นักเรียน {kitFixtures.studentCount} คน</Badge>
          <Badge intent="accent">กำลังเรียน</Badge>
          <Badge>เวลาใกล้หมด</Badge>
          <Badge>เรียนจบแล้ว</Badge>
          <Badge>ฉบับร่าง</Badge>
        </div>
      </div>
    </div>
  );
}
