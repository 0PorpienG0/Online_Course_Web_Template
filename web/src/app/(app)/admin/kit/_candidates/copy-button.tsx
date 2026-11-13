/**
 * CopyButton — explore zone candidate.
 *
 * VERIFICATION: renders the REAL <CopyButton> in 2 variant/size pairings —
 * no inline composition.
 */

import { CopyButton } from "@/shared/ui/copy-button";
import { kitFixtures } from "../_fixtures";

export default function CopyButtonCandidates() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        แกนสำรวจ: ตัวแปร (variant) และขนาด (size) ของปุ่มคัดลอก
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <CopyButton
          value={kitFixtures.sessionId}
          label="คัดลอก"
          copiedLabel="คัดลอกแล้ว"
          variant="outline"
          size="sm"
        />
        <CopyButton
          value={kitFixtures.sessionId}
          label="คัดลอกรหัสเซสชัน"
          copiedLabel="คัดลอกแล้ว"
          variant="secondary"
          size="default"
        />
      </div>
    </div>
  );
}
