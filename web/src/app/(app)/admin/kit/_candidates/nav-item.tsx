/**
 * Nav item — explore zone candidate.
 *
 * EXPLORATION: does NOT render the full AppSidebar. Composes an isolated
 * nav-item unit in 3 states, matching the sidebar's real tokens — active =
 * `bg-muted text-foreground`, idle = `text-muted-foreground`, focus ring =
 * `focus-visible:ring-1 focus-visible:ring-ring` — since the unit worth
 * comparing is the row itself, not the whole sidebar shell.
 *
 * This copy of the sidebar's classes must track `app-sidebar.tsx` by hand, and
 * it already drifted once: it kept the old 3px ring after the real sidebar moved
 * to the 1px one, so the board showed a focus state the product no longer had.
 * `design-system.test.ts` now fails on the old pattern anywhere in src/.
 *
 * Client component because the specimen rows keep a real focusable <a> (the
 * focus ring is part of what's being compared) but must not navigate.
 */

"use client";

import { BookOpen } from "lucide-react";

import { cn } from "@/shared/utils/cn";

function NavItemRow({
  label,
  state,
  active,
}: {
  label: string;
  state: string;
  active?: boolean;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{state}</p>
      <a
        href="#"
        className={cn(
          "flex min-h-11 w-56 items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-1 focus-visible:ring-ring",
          active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
        onClick={(e) => e.preventDefault()}
      >
        <BookOpen className="size-4 shrink-0" aria-hidden="true" />
        {label}
      </a>
    </div>
  );
}

export default function NavItemCandidates() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        แกนสำรวจ: สถานะของรายการเมนูข้าง — ปกติ, กำลังใช้งาน, ชี้ค้าง (hover)
      </p>
      <div className="flex flex-wrap gap-4">
        <NavItemRow label="คอร์สเรียน" state="ปกติ (idle)" />
        <NavItemRow label="คอร์สเรียน" state="กำลังใช้งาน (active)" active />
        <NavItemRow label="คอร์สเรียน" state="ชี้ค้าง (hover) — จำลองด้วย hover: จริง" />
      </div>
    </div>
  );
}
