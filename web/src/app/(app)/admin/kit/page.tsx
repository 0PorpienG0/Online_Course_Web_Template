/**
 * Design-system kit board — UNLISTED admin route (deliberately absent from ADMIN_SURFACES).
 * Renders the real components + tokens for review. DESIGN.md is the source of truth;
 * on conflict, DESIGN.md wins and the code is wrong.
 */

import { cn } from "@/shared/utils/cn";

import { kitFixtures } from "./_fixtures";
import ButtonCandidates from "./_candidates/button";
import FocusRingCandidates from "./_candidates/focus-ring";
import BadgeCandidates from "./_candidates/badge";
import EmptyStateCandidates from "./_candidates/empty-state";
import CardCandidates from "./_candidates/card";
import InputCandidates from "./_candidates/input";
import DialogCandidates from "./_candidates/dialog";
import CopyButtonCandidates from "./_candidates/copy-button";
import ProgressCandidates from "./_candidates/progress";
import StatCandidates from "./_candidates/stat";
import NavItemCandidates from "./_candidates/nav-item";

// Canonical reference zone: one small tile per token. Every swatch reads the
// REAL CSS custom property via inline style — never a hardcoded hex — so this
// board can never silently drift from globals.css.
const TOKEN_SWATCHES: { token: string; label: string }[] = [
  { token: "--background", label: "background" },
  { token: "--card", label: "card (surface)" },
  { token: "--muted", label: "muted (surface)" },
  { token: "--foreground", label: "foreground (ink)" },
  { token: "--muted-foreground", label: "muted-foreground" },
  { token: "--border", label: "border" },
  { token: "--ember", label: "ember" },
  { token: "--ember-hover", label: "ember-hover" },
  { token: "--ember-soft", label: "ember-soft" },
  { token: "--ember-ink", label: "ember-ink" },
  { token: "--on-ember", label: "on-ember" },
  { token: "--success", label: "success" },
  { token: "--warning", label: "warning" },
  { token: "--destructive", label: "destructive / error" },
];

// Explore zone: one section per primary component, in review order. Each
// entry's `caption` names the axis under exploration in one line; the
// candidate module itself carries the fuller header comment (real component
// verification vs. inline exploration) and any per-row Thai captions.
const EXPLORE_SECTIONS: {
  name: string;
  caption: string;
  Component: React.ComponentType;
}[] = [
  {
    name: "Button",
    caption: "ปุ่ม — ตัดสินใจแล้ว: hover เข้มขึ้น, cursor มือชี้, 44px บนอุปกรณ์สัมผัส",
    Component: ButtonCandidates,
  },
  {
    name: "Focus ring",
    caption: "วงแหวนโฟกัส — ตัดสินใจแล้ว: แบบ ง (บาง 1px ไม่มีแสงเรือง) ต้องกด Tab ไล่ดู ⌨",
    Component: FocusRingCandidates,
  },
  {
    name: "Badge",
    caption: "ป้าย — ตัดสินใจแล้ว: คงรูปทรงและการเติมสี เปลี่ยนเฉพาะความแน่น",
    Component: BadgeCandidates,
  },
  {
    name: "EmptyState",
    caption: "สถานะว่างเปล่า — ตัดสินใจแล้ว: แบบกึ่งกลาง (ก) ขึ้นเป็นของจริงแล้ว",
    Component: EmptyStateCandidates,
  },
  {
    name: "Card",
    caption: "การ์ดคอร์ส — สถานะกำลังเรียน, หมดอายุ, เรียนจบ",
    Component: CardCandidates,
  },
  {
    name: "Input",
    caption: "ช่องกรอกข้อมูล — ตัดสินใจแล้ว: คงเนื้อพื้นผิวเดิม, 44px บนอุปกรณ์สัมผัส",
    Component: InputCandidates,
  },
  {
    name: "Dialog",
    caption: "กล่องโต้ตอบ — ยืนยันการทำลายข้อมูล",
    Component: DialogCandidates,
  },
  {
    name: "CopyButton",
    caption: "ปุ่มคัดลอก — ตัวแปรและขนาด",
    Component: CopyButtonCandidates,
  },
  {
    name: "Progress rail",
    caption: "แถบความคืบหน้า — เนื้อหาเทียบกับงบเวลาดู",
    Component: ProgressCandidates,
  },
  {
    name: "Stat card",
    caption: "การ์ดสถิติ — ของจริงที่ใช้งานอยู่",
    Component: StatCandidates,
  },
  {
    name: "Nav item",
    caption: "รายการเมนู — ปกติ, ใช้งานอยู่, ชี้ค้าง",
    Component: NavItemCandidates,
  },
];

function TokenSwatch({ token, label }: { token: string; label: string }) {
  return (
    <div className={cn("overflow-hidden rounded-lg border border-border")}>
      <div
        className="h-12 w-full"
        style={{ background: `var(${token})` }}
        aria-hidden="true"
      />
      <div className="px-2 py-1.5">
        <p className="text-xs text-muted-foreground">{token}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function ExploreSection({
  name,
  caption,
  Component,
}: {
  name: string;
  caption: string;
  Component: React.ComponentType;
}) {
  return (
    <section className="space-y-3 rounded-lg border border-border p-4">
      <div className="space-y-1">
        <h3 className="font-heading text-sm font-semibold tracking-tight">
          {name}
        </h3>
        <p className="text-sm text-muted-foreground">{caption}</p>
      </div>
      <Component />
    </section>
  );
}

export default function KitBoardPage() {
  return (
    <div className="space-y-16 pb-24">
      {/* ── Zone A — canonical reference (verification only, no knobs) ── */}
      <section className="space-y-8">
        <div className="space-y-1">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            ผังดีไซน์ระบบ (Kit Board)
          </h1>
          <p className="text-sm text-muted-foreground">
            โซนอ้างอิง — ยืนยันโทเค็นและตัวอักษรจริงจากระบบ ไม่มีตัวเลือกให้ปรับแต่งในโซนนี้
          </p>
        </div>

        {/* Token swatches */}
        <div className="space-y-3">
          <h2 className="font-heading text-lg font-semibold tracking-tight">
            ตัวอย่างโทเค็นสี
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {TOKEN_SWATCHES.map((swatch) => (
              <TokenSwatch key={swatch.token} token={swatch.token} label={swatch.label} />
            ))}
          </div>
        </div>

        {/* Type specimens */}
        <div className="space-y-4">
          <h2 className="font-heading text-lg font-semibold tracking-tight">
            ตัวอย่างตัวอักษร
          </h2>

          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">display / heading</p>
            <p className="font-heading text-3xl font-semibold tracking-tight">
              ระบบดีไซน์สำหรับคอร์สออนไลน์
            </p>
          </div>

          <div className="max-w-sm space-y-1">
            <p className="text-xs text-muted-foreground">
              body — ชื่อคอร์สยาว (ทดสอบการตัดบรรทัด)
            </p>
            <p className="text-base text-foreground">{kitFixtures.courseTitle}</p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              body — ป้ายกำกับสองภาษา (~90% ไทย / 10% English)
            </p>
            <p className="text-base text-foreground">{kitFixtures.bilingualLabel}</p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              ตัวเลข — ต้องใช้ font-sans + tabular-nums เสมอ ห้ามใช้ font-mono
            </p>
            <p className="text-base text-foreground tabular-nums">
              {kitFixtures.durationDisplay} · เปิดดูแล้ว {kitFixtures.durationUsedSeconds} วินาที จากทั้งหมด{" "}
              {kitFixtures.durationCapSeconds} วินาที
            </p>
            <p className="text-base text-foreground tabular-nums">
              ความคืบหน้า {kitFixtures.completionPercentage}% · นักเรียน {kitFixtures.studentCount} คน · บทเรียน{" "}
              {kitFixtures.lessonCount} บท
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              machine string (caged) — จุดเดียวที่อนุญาตให้ใช้ font-mono ในหน้านี้
            </p>
            <p className="font-mono text-sm text-muted-foreground">{kitFixtures.sessionId}</p>
          </div>
        </div>
      </section>

      {/* ── Zone B — explore (candidate compositions per component, for pick) ── */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-heading text-lg font-semibold tracking-tight">
            โซนสำรวจ
          </h2>
          <p className="text-sm text-muted-foreground">
            คอมโพเนนต์หลักแต่ละตัวพร้อมตัวเลือกให้เปรียบเทียบและเลือกผู้ชนะ
          </p>
        </div>
        <div className="space-y-6">
          {EXPLORE_SECTIONS.map(({ name, caption, Component }) => (
            <ExploreSection key={name} name={name} caption={caption} Component={Component} />
          ))}
        </div>
      </section>
    </div>
  );
}
