/**
 * Input — explore zone, DECIDED.
 *
 * Two axes were put up; the human resolved both:
 *   1ก fill  — NO CHANGE. The page-coloured fill stays, so the --input/--border
 *              1.23:1 contrast failure remains DEFERRED to the Forms phase
 *              (Phase 6) exactly as DESIGN.md says. The scope collision this
 *              file used to warn about resolved itself: nothing was pulled
 *              forward.
 *   2ค shape — radius KEPT at rounded-lg; height gains `pointer-coarse:h-11`.
 *              PROMOTED. 40px on a mouse, 44px on touch.
 *
 * The touch floor is now consistent between Input and Button, which matters:
 * they sit next to each other in every form, and a 44px button beside a 40px
 * field would look misaligned on a phone.
 *
 * Axis 3 (composition) was never a pick — it is a standing note about a missing
 * component, left below.
 */

import { Input } from "@/shared/ui/input";

export default function InputCandidates() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        ตัดสินใจแล้ว: คงเนื้อพื้นผิวเดิม (1ก — เรื่องคอนทราสต์ยังเลื่อนไปเฟส Forms ตามเดิม)
        และคงความโค้งเดิม เพิ่มความสูงเป็น 44px เฉพาะอุปกรณ์สัมผัส (2ค)
      </p>

      <div className="space-y-3 rounded-md border border-border p-4">
        <div className="space-y-0.5">
          <h4 className="text-sm font-medium text-foreground">
            ของจริง — 40px บนเมาส์, 44px บนอุปกรณ์สัมผัส
          </h4>
          <p className="text-xs text-muted-foreground">
            ต้องดูบนมือถือจริง (หรือเปิด device toolbar ในเครื่องมือนักพัฒนา) จึงจะเห็นความสูง 44px
            — บนเดสก์ท็อปหน้าตาต้องเหมือนเดิมทุกประการ
          </p>
        </div>
        <div className="max-w-sm space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="kit-input-email" className="text-sm font-medium text-foreground">
              อีเมล
            </label>
            <Input id="kit-input-email" type="email" placeholder="you@example.com" />
            <p className="text-xs text-muted-foreground">ใช้อีเมลที่ผู้สอนลงทะเบียนให้</p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="kit-input-error" className="text-sm font-medium text-foreground">
              รหัสผ่าน
            </label>
            <Input
              id="kit-input-error"
              type="password"
              aria-invalid="true"
              defaultValue="123"
              aria-describedby="kit-input-error-msg"
            />
            <p id="kit-input-error-msg" className="text-xs text-destructive">
              รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-1 rounded-md border border-border p-4">
        <h4 className="text-sm font-medium text-foreground">
          หมายเหตุค้างไว้ — ยังไม่มีคอมโพเนนต์ Field
        </h4>
        <p className="text-xs text-muted-foreground">
          label / helper / error ยังถูกเขียนซ้ำเองในทุกฟอร์ม (ฟอร์มแอดมิน 5 ที่ ยังก๊อป
          คลาสของ input ไปวางตรง ๆ ด้วย) — เป็นช่องว่างของ &quot;ชั้นคอมโพเนนต์&quot;
          แบบเดียวกับ PageTitle/SectionHeading ที่ DESIGN.md พูดถึง ไม่ใช่ตัวเลือกให้เลือกที่นี่
        </p>
      </div>
    </div>
  );
}
