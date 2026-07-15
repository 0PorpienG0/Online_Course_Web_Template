/**
 * Badge — explore zone, DECIDED.
 *
 * Three axes were explored; the human resolved all three:
 *   1ก shape   — pill (`rounded-full`) KEPT. No change.
 *   2ข density — px-2 py-0.5 → px-2.5 py-1. PROMOTED. Thai stacks vowels and
 *                tone marks above and below the baseline; the tight box
 *                crowded them, and DESIGN.md's density is "comfortable →
 *                spacious".
 *   3ก fill    — tinted + border KEPT. No change.
 *
 * So only the density moved. Every badge below is the real <Badge>; the losing
 * inline compositions are deleted.
 *
 * Known and deliberately kept (3ก): the scale mixes two fill systems —
 * outline/warning/success carry a border, neutral/accent do not. Reviewed at
 * full size and chosen as-is.
 */

import { Badge } from "@/shared/ui/badge";

import { kitFixtures } from "../_fixtures";

const VARIANTS = ["outline", "neutral", "accent", "warning", "success"] as const;

export default function BadgeCandidates() {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        ตัดสินใจแล้ว: คงรูปทรงแคปซูล (1ก) และการเติมสีแบบเดิม (3ก) เปลี่ยนเฉพาะความแน่นให้โปร่งขึ้น
        (2ข) — ป้ายทุกอันด้านล่างคือคอมโพเนนต์จริง
      </p>

      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">ตัวแปรทั้งหมด</p>
        <div className="flex flex-wrap gap-2">
          {VARIANTS.map((variant) => (
            <Badge key={variant} variant={variant}>
              {variant}
            </Badge>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">
          การใช้งานจริง — ความแน่นใหม่ต้องมีที่ว่างพอสำหรับสระบน/ล่างของภาษาไทย
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge variant="neutral">นักเรียน {kitFixtures.studentCount} คน</Badge>
          <Badge variant="accent">กำลังเรียน</Badge>
          <Badge variant="warning">เวลาใกล้หมด</Badge>
          <Badge variant="success">เรียนจบแล้ว</Badge>
          <Badge variant="outline">ฉบับร่าง</Badge>
        </div>
      </div>
    </div>
  );
}
