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
//
// Phase 5 — this is now a thin wrapper around the shared `PlayerChip`
// primitive (shared/ui/player-chip.tsx). Q6 of the player/watch redesign
// grill: this was one of 3 independent copies of the same "quiet chip"
// recipe, promoted to a single component. `variant` is the
// ?chipVariant=v1|v2|v3 design exploration, read once in player-core.tsx and
// threaded down here — this file still has no knowledge of the URL itself.
// role/aria-live/pointer-events/z-order/position are unchanged from before
// this promotion.

import { Clock } from "lucide-react";
import { PlayerChip, type PlayerChipVariant } from "@/shared/ui/player-chip";
import { watchWarningText } from "./watch-budget";

export interface WatchBudgetChipProps {
  remaining: number | null;
  isPseudoFullscreen?: boolean;
  variant?: PlayerChipVariant;
}

export function WatchBudgetChip({
  remaining,
  isPseudoFullscreen,
  variant,
}: WatchBudgetChipProps) {
  const text = watchWarningText(remaining);
  if (text === null) return null;

  return (
    <PlayerChip
      data-testid="watch-budget-chip"
      variant={variant}
      icon={<Clock className="size-3" />}
      className={isPseudoFullscreen ? "absolute right-3 top-14" : "absolute right-3 top-3"}
    >
      {text}
    </PlayerChip>
  );
}
