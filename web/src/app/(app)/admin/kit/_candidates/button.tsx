/**
 * Button — explore zone, DECIDED.
 *
 * The four divergence axes this section used to explore are resolved. The
 * human's call: keep the button's existing shape (h-10 touch floor, rounded-lg
 * radius, no hover lift) and change only the hover colour + the cursor. Both
 * changes are PROMOTED into the real `shared/ui/button.tsx`, so every button
 * below is the real component — there is no inline composition left here.
 *
 *   - hover  → `hover:bg-primary-hover` (darkens toward --ember-hover).
 *             `bg-primary/80` composited LIGHTER on this warm page, which is
 *             the opposite of what a hover should do.
 *   - cursor → `cursor-pointer` on the base. Base UI renders a <button>, which
 *             gets the default arrow cursor; disabled:pointer-events-none
 *             already suppresses it when disabled.
 *
 * The 40px-vs-44px conflict that used to sit at the bottom of this section is
 * RESOLVED, and not by picking a number: the button keeps its 40px visual on a
 * mouse and reaches DESIGN.md's 44px touch floor via `pointer-coarse:h-11`
 * (`pointer-coarse:size-11` for `icon`) only where a finger is doing the
 * tapping. "Keep the button the same" and the a11y floor both hold, because
 * they were never actually in conflict — they apply to different input devices.
 * xs/sm are deliberately left alone: bumping them would collapse the size
 * ladder into a single size on mobile.
 */

import { Button } from "@/shared/ui/button";

function Row({
  axisLabel,
  caption,
  children,
}: {
  axisLabel: string;
  caption: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2 rounded-md border border-border p-4">
      <div className="space-y-0.5">
        <h4 className="text-sm font-medium text-foreground">{axisLabel}</h4>
        <p className="text-xs text-muted-foreground">{caption}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export default function ButtonCandidates() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        ตัดสินใจแล้ว: คงรูปทรงเดิมทั้งหมด เปลี่ยนเฉพาะสี hover ให้เข้มขึ้น และเพิ่ม cursor
        แบบมือชี้ — ทั้งสองอย่างขึ้นเป็นของจริงแล้ว ปุ่มทุกปุ่มด้านล่างคือคอมโพเนนต์จริง
      </p>

      <Row
        axisLabel="สถานะ hover (เข้มขึ้น) + cursor"
        caption="ชี้เมาส์ค้างไว้: พื้นหลังต้องเข้มขึ้นเป็น --ember-hover และเคอร์เซอร์ต้องเป็นรูปมือชี้ (เดิม bg-primary/80 ทำให้ปุ่มจางลง ไม่ใช่เข้มขึ้น)"
      >
        <Button>เริ่มเรียน</Button>
        <Button variant="outline">ยกเลิก</Button>
        <Button variant="secondary">บันทึกฉบับร่าง</Button>
        <Button variant="ghost">ข้าม</Button>
        <Button variant="destructive">ลบ</Button>
        <Button disabled>ปิดใช้งาน (ไม่มี cursor)</Button>
      </Row>

      <Row
        axisLabel="ขนาดทั้งหมด (real sizes)"
        caption="ยืนยันว่า cursor และ hover ใหม่มีผลกับทุกขนาด"
      >
        <Button size="xs">xs</Button>
        <Button size="sm">sm</Button>
        <Button size="default">default</Button>
        <Button size="lg">lg</Button>
      </Row>

      <Row
        axisLabel="พื้นที่แตะ — ตัดสินใจแล้ว: 40px บนเมาส์, 44px บนอุปกรณ์สัมผัส"
        caption="ปุ่มจริงคงความสูงเดิมบนเดสก์ท็อป และขยายถึงขั้นต่ำ 44px ของ DESIGN.md เฉพาะ pointer: coarse — ต้องดูบนมือถือจริง (หรือ device toolbar) จึงจะเห็น ส่วน xs/sm คงเดิมโดยตั้งใจ ไม่งั้นขนาดทั้งสามจะเท่ากันหมดบนมือถือ"
      >
        <Button>เริ่มเรียน</Button>
        <Button size="icon" aria-label="ตัวอย่างไอคอน">
          ★
        </Button>
        <Button size="sm">sm (คงเดิม)</Button>
        <Button size="xs">xs (คงเดิม)</Button>
      </Row>
    </div>
  );
}
