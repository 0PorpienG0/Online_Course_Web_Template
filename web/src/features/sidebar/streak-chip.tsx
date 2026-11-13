"use client";

import { useMemo } from "react";
import { FlameIcon } from "@/shared/ui/n00-icons";

import { buildActivitySample } from "@/features/dashboard/home-sample";

// N00's day-streak chip in the top bar. SAMPLE: the platform does not record
// daily activity yet, so the number comes from `home-sample.ts` (the same
// figure the dashboard's streak tile shows). A plain chip, as in the mockup.
export function StreakChip() {
  const { streakDays } = useMemo(() => buildActivitySample(new Date()), []);
  return (
    <span
      role="img"
      data-testid="streak-chip"
      title="Day streak"
      aria-label={`${streakDays}-day streak, sample data`}
      className="mx-1 inline-flex h-[30px] flex-none items-center gap-1 rounded-full bg-[#fff1e6] pr-2.5 pl-2 text-[13px] text-[#b4410d] tabular-nums"
    >
      <FlameIcon className="size-[15px] fill-current" strokeWidth={0} aria-hidden="true" />
      <b className="font-bold">{streakDays}</b>
    </span>
  );
}
