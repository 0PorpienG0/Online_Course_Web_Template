/**
 * Dialog — explore zone candidate.
 *
 * VERIFICATION: a trigger <Button> opens the REAL <Dialog title="ยืนยันการลบ">
 * with a short Thai body and a cancel/confirm action row. Client component
 * because opening/closing needs local state.
 */

"use client";

import { useState } from "react";

import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";

export default function DialogCandidates() {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        แกนสำรวจ: กล่องโต้ตอบยืนยันการทำลาย (destructive confirm) เปิด/ปิดด้วย state จริง
      </p>

      <Button variant="destructive" onClick={() => setOpen(true)}>
        ลบคอร์ส
      </Button>

      <Dialog open={open} onClose={() => setOpen(false)} title="ยืนยันการลบ">
        <p className="mt-2 text-sm text-muted-foreground">
          การลบคอร์สนี้จะลบบทเรียนและวิดีโอทั้งหมดอย่างถาวร ไม่สามารถย้อนกลับได้
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            ยกเลิก
          </Button>
          <Button variant="destructive" onClick={() => setOpen(false)}>
            ยืนยันลบ
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
