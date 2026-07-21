// WatchBudget variant board — three genuinely different ways to frame a
// capped student's remaining watch time (Phase 5).
//
// This is NOT content progress and must never be computed (or read) as a
// fraction of course length — a capped student's watch budget and the
// course's total runtime are independent numbers (a 4h course with a 2h cap
// is not "50% done" in any sense this block expresses). All three variants
// deliberately avoid `bg-primary`, which is reserved for the CTA and the
// content-progress fill (`OutlineProgressHeader`), so the two bars can never
// be mistaken for one another even sitting side by side on the same page.
//
// A reached budget is an EXPECTED LIMIT, not an error (DESIGN "Security
// Tone"): green/amber/red all resolve to non-alarm fills (`bg-success` /
// `bg-warning`), with "red" sharing `bg-warning` rather than reaching for
// `bg-destructive` — the reached state is distinguished by the meter's
// *value* (100%) and by plain factual copy ("ใช้ครบแล้ว" — fully used, not
// "หมด!" or a red banner), never by an alarm color.
//
// All math (used/cap/remaining seconds, formatted labels, usedPercent, tone
// bucket) is already done in `../_derive`'s `WatchBudgetView` — these are
// pure presentation over that view-model; nothing here recomputes it.
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/utils/cn";

import type { WatchBudgetVariant, WatchBudgetVariantProps } from "./types";

/**
 * Fill color per drain-meter bucket, shared by all three variants. "red" (the
 * reached bucket) deliberately reuses `bg-warning` rather than an alarm
 * color — see the module header's Security Tone note.
 */
const TONE_FILL: Record<WatchBudgetVariantProps["budget"]["tone"], string> = {
  green: "bg-success",
  amber: "bg-warning",
  red: "bg-warning",
};

/** One shared accessible name for the meter, across all three variants. */
function meterAccessibleLabel(budget: WatchBudgetVariantProps["budget"]): string {
  return `งบเวลาดู ใช้ไปแล้ว ${budget.usedLabel} จากทั้งหมด ${budget.capLabel} เหลืออีก ${budget.remainingLabel}`;
}

// ---------------------------------------------------------------------------
// v1 — "มาตรวัดแนวนอน" (the drain meter, refined)
//
// Argues for the familiar "fuel gauge" read: a continuous horizontal bar is
// the fastest shape to scan at a glance, and it is the shape people already
// bring the right mental model to ("a bar filling toward its edge is a normal
// limit, not a verdict") — so leaning into it, rather than away from it, is
// the quiet choice as long as the fill never turns alarm-colored.
// ---------------------------------------------------------------------------

function WatchBudgetMeterVariant({ budget }: WatchBudgetVariantProps) {
  const { usedPercent, usedLabel, capLabel, remainingLabel, tone } = budget;

  return (
    <div className="w-full space-y-2 rounded-lg border border-border bg-muted/40 p-4">
      <p className="text-xs font-medium tracking-wide text-muted-foreground">งบเวลาดู</p>
      <div
        role="progressbar"
        aria-valuenow={usedPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={meterAccessibleLabel(budget)}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn("h-full rounded-full transition-[width]", TONE_FILL[tone])}
          style={{ width: `${usedPercent}%` }}
        />
      </div>
      <p className="text-sm tabular-nums text-foreground">
        เหลืออีก <span className="font-medium">{remainingLabel}</span>{" "}
        <span className="text-muted-foreground">
          · ใช้ไป {usedLabel} จากทั้งหมด {capLabel}
        </span>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// v2 — "ประโยคเวลาที่เหลือ" (remaining-time-led statement)
//
// Argues the opposite: the meter is machinery, and the number a student
// actually needs — how much time is left — should lead as a plain statement,
// with the bar demoted to a thin confirming hairline underneath rather than
// the star of the block. At the reached state, the headline switches to a
// flat factual sentence ("ใช้ครบแล้ว") instead of reading "0m เหลืออีก" as
// if the countdown just failed.
// ---------------------------------------------------------------------------

function WatchBudgetStatementVariant({ budget }: WatchBudgetVariantProps) {
  const { usedPercent, usedLabel, capLabel, remainingLabel, tone, remainingSeconds } = budget;
  const reached = remainingSeconds <= 0;

  return (
    <div className="w-full space-y-2 rounded-lg border border-border p-4">
      <p className="text-xs font-medium tracking-wide text-muted-foreground">งบเวลาดู</p>

      {reached ? (
        <p className="text-lg font-semibold text-foreground">ใช้ครบแล้ว</p>
      ) : (
        <p className="flex items-baseline gap-1.5">
          <span className="text-2xl font-semibold tabular-nums text-foreground">
            {remainingLabel}
          </span>
          <span className="text-sm text-muted-foreground">เหลืออีก</span>
        </p>
      )}

      <div
        role="progressbar"
        aria-valuenow={usedPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={meterAccessibleLabel(budget)}
        className="h-1 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn("h-full rounded-full transition-[width]", TONE_FILL[tone])}
          style={{ width: `${usedPercent}%` }}
        />
      </div>

      <p className="text-xs tabular-nums text-muted-foreground">
        ใช้ไป {usedLabel} จากทั้งหมด {capLabel} (เหลืออีก {remainingLabel})
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// v3 — "ชิปสรุปแบบเรียบ" (quiet chip + tick rail)
//
// Argues for the smallest possible footprint: a one-line chip (built on the
// locked `Badge` primitive) states the fact, and the meter itself is a row of
// discrete ticks rather than one continuous fill. A fully-lit row of ten
// quiet ticks reads as a tally ("here is where things stand"), never as one
// solid wall of color the way a 100%-filled continuous bar can — which is
// the most direct answer to "reads as a normal boundary, not a warning" at
// exactly the state that matters most, the reached one.
// ---------------------------------------------------------------------------

const TICK_COUNT = 10;

function TickRail({
  usedPercent,
  tone,
  label,
}: {
  usedPercent: number;
  tone: WatchBudgetVariantProps["budget"]["tone"];
  label: string;
}) {
  const filledCount = Math.round((usedPercent / 100) * TICK_COUNT);

  return (
    <div
      role="progressbar"
      aria-valuenow={usedPercent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className="flex gap-1"
    >
      {Array.from({ length: TICK_COUNT }, (_, index) => (
        <span
          key={index}
          className={cn(
            "h-2 flex-1 rounded-full",
            index < filledCount ? TONE_FILL[tone] : "bg-muted",
          )}
        />
      ))}
    </div>
  );
}

function WatchBudgetChipVariant({ budget }: WatchBudgetVariantProps) {
  const { usedPercent, usedLabel, capLabel, remainingLabel, tone, remainingSeconds } = budget;
  const reached = remainingSeconds <= 0;
  const chipLabel = reached ? "ใช้ครบแล้ว" : `เหลืออีก ${remainingLabel}`;

  return (
    <div className="w-full space-y-2 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium tracking-wide text-muted-foreground">งบเวลาดู</p>
        <Badge className="tabular-nums">
          {chipLabel}
        </Badge>
      </div>
      <TickRail usedPercent={usedPercent} tone={tone} label={meterAccessibleLabel(budget)} />
      <p className="text-xs tabular-nums text-muted-foreground">
        ใช้ไป {usedLabel} · เหลืออีก {remainingLabel} · จากทั้งหมด {capLabel}
      </p>
    </div>
  );
}

export const watchBudgetVariants: WatchBudgetVariant[] = [
  {
    id: "v1",
    name: "มาตรวัดแนวนอน",
    blurb: "แถบวัดต่อเนื่องแบบมาตรวัดน้ำมัน อ่านง่ายในสายตาแรก",
    Component: WatchBudgetMeterVariant,
  },
  {
    id: "v2",
    name: "ประโยคเวลาที่เหลือ",
    blurb: "ขึ้นต้นด้วยตัวเลขเวลาที่เหลือเป็นประโยค แถบวัดลดบทบาทเป็นเส้นบาง",
    Component: WatchBudgetStatementVariant,
  },
  {
    id: "v3",
    name: "ชิปสรุปแบบเรียบ",
    blurb: "ชิปคำสรุปบรรทัดเดียวคู่กับแถบขีดแยกส่วน ให้พื้นที่น้อยที่สุด",
    Component: WatchBudgetChipVariant,
  },
];
