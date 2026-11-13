/**
 * Focus ring — explore zone, DECIDED (option ง).
 *
 * The human picked ง: the thinnest option — a 1px full-strength ember ring plus
 * an ember border, no halo. It is PROMOTED system-wide, so every control below
 * is the real component; the losing options are gone.
 *
 * What actually changed: `focus-visible:ring-3 focus-visible:ring-ring/50`
 * (3px ember at half opacity) → `focus-visible:ring-1 focus-visible:ring-ring`
 * (1px ember at full opacity), across all 9 sites — button, input, the sidebar
 * nav + avatar, and the five admin forms that had copy-pasted the pattern.
 * The old ring's problem was as much the 50% opacity as the 3px: a translucent
 * ember over a warm page composites to a muddy wash instead of a line.
 *
 * DOC DRIFT RESOLVED: DESIGN.md used to describe "the 3px `brand-soft` ring
 * already defined". No such ring ever existed in code. DESIGN.md now documents
 * what is actually built.
 *
 * ⌨ USE THE KEYBOARD. `:focus-visible` does not trigger on mouse click — press
 * Tab to walk the controls below, or nothing will look focused.
 *
 * ⚠ KNOWN TRADE-OFF, deliberately accepted and worth re-checking on a real
 * screen: ง is thinnest, so it is also the least noticeable — and it is not
 * uniformly 2px. On a bordered control (input, outline button) focus paints a
 * 1px ember border PLUS a 1px ember ring = 2px of contiguous ember. But on the
 * primary button the ember border is invisible against the ember fill, so focus
 * reads as a single 1px ember line against the page; same for the borderless
 * sidebar nav items. 1px still clears WCAG 1.4.11's 3:1 contrast floor (ember
 * on the page bg is 4.65:1), but it is under the 2px perimeter that WCAG 2.2's
 * SC 2.4.11 (Focus Appearance, AA) asks for. Moving to `ring-2` would satisfy
 * 2.4.11 everywhere and is a one-word change if the thin line proves too quiet
 * in use.
 */

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

function Row({
  name,
  caption,
  children,
}: {
  name: string;
  caption: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3 rounded-md border border-border p-4">
      <div className="space-y-0.5">
        <h4 className="text-sm font-medium text-foreground">{name}</h4>
        <p className="text-xs text-muted-foreground">{caption}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">{children}</div>
    </div>
  );
}

export default function FocusRingCandidates() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        ตัดสินใจแล้ว: เลือกแบบ ง (บางที่สุด) — วงแหวน ember 1px ทึบแสงเต็ม ไม่มีแสงเรือง
        ใช้ทั้งระบบแล้วทั้ง 9 จุด
        <span className="text-foreground">
          {" "}
          ⌨ ต้องกด Tab ไล่ดูเท่านั้น การคลิกเมาส์จะไม่ทำให้เกิด :focus-visible
        </span>
      </p>

      <Row
        name="ปุ่มที่มีเส้นขอบ — โฟกัสหนา 2px (เส้นขอบ 1px + วงแหวน 1px)"
        caption="กรณีที่ ง ทำงานได้ดีที่สุด: เส้นขอบกลายเป็น ember แล้วมีวงแหวน ember ต่อออกไปอีก 1px รวมเป็น ember ติดกัน 2px"
      >
        <Button variant="outline">ยกเลิก</Button>
        <Button variant="secondary">บันทึกฉบับร่าง</Button>
        <Button variant="destructive">ลบ</Button>
        <Input placeholder="ช่องกรอกข้อมูล" className="max-w-56" />
      </Row>

      <Row
        name="⚠ ปุ่มหลัก — โฟกัสเหลือ 1px"
        caption="เส้นขอบ ember มองไม่เห็นเพราะพื้นปุ่มก็เป็น ember อยู่แล้ว เหลือแต่วงแหวน 1px ตัดกับพื้นหน้า — ผ่านเกณฑ์คอนทราสต์ 3:1 แต่บางกว่าเกณฑ์ความหนา 2px ของ WCAG 2.2 (SC 2.4.11)"
      >
        <Button>เริ่มเรียน</Button>
        <Button size="icon" aria-label="ตัวอย่างไอคอน">
          ★
        </Button>
      </Row>
    </div>
  );
}
