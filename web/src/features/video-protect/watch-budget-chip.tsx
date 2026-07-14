"use client";

// Batch 3 / F13 (Q4) — in-player "quiet chip" warning a capped student their
// watch budget is running low. Purely presentational: text comes from
// watchWarningText (watch-budget.ts) which already governs hide/show and
// exact copy — this component just renders it (or nothing).
//
// Z-order (see player-core.tsx's documented layers, D3): the watermark is
// z-10 and must NEVER be occluded (forensic requirement). This chip sits at
// z-5 — strictly below the watermark — and is pointer-events-none so it can
// never intercept clicks meant for the video/controls beneath/above it.
//
// Fix 3c — the chip lives in the top-RIGHT corner (right-3 top-3 windowed).
// In pseudo-fullscreen it drops to top-14 so it clears the fullscreen exit-✕
// button, which is pinned top-right (size-9, ~0.75rem inset) in that mode.
// This frees the top-left top-3 slot, now reclaimed by the F21 save-failure
// chip in player-core.tsx.

import { cn } from "@/shared/utils/cn";
import { watchWarningText } from "./watch-budget";

export interface WatchBudgetChipProps {
  remaining: number | null;
  isPseudoFullscreen?: boolean;
}

export function WatchBudgetChip({
  remaining,
  isPseudoFullscreen,
}: WatchBudgetChipProps) {
  const text = watchWarningText(remaining);
  if (text === null) return null;

  return (
    <div
      data-testid="watch-budget-chip"
      // role=status + aria-live=polite so the time-sensitive low-budget
      // warning is announced to screen-reader users as it steps down, not
      // just shown visually. Chip is pointer-events-none / display-only.
      role="status"
      aria-live="polite"
      className={cn(
        "pointer-events-none absolute z-[5] rounded-md border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white/70 backdrop-blur",
        isPseudoFullscreen ? "right-3 top-14" : "right-3 top-3",
      )}
    >
      {text}
    </div>
  );
}
