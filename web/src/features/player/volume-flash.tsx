"use client";

// Lane D — VolumeFlash: the top-centre "🔊 70%" volume confirmation overlay.
//
// Decorative, pointer-events-none HUD that confirms a keyboard volume change.
// It is driven by a single signal owned by CoursePlayer's volume choke point
// (changeVolumeWithFlash / toggleMuteWithFlash), so the keyboard shortcuts
// (↑/↓ volume, M mute) all flash through the same path. The control-bar volume
// slider does NOT flash — it has its own live thumb/fill feedback.
//
// Sibling of SeekFlash, but deliberately simpler: there is no per-press scale
// animation. Volume is nudged in small repeated steps (±5%), so a re-mounting
// scale/fade keyframe would strobe while the key is held. Instead the pill is a
// static HUD that CoursePlayer's timer simply removes after the hold window.

import type React from "react";

import { VolumeGlyph } from "./volume-glyph";

/** How long the volume HUD stays on screen after the last change. Single source
 *  of truth — the CoursePlayer timer that clears the signal imports this. */
export const VOLUME_FLASH_DURATION_MS = 900;

export interface VolumeFlashState {
  /** Current volume level in [0, 1] after the change. */
  volume: number;
  /** Whether the element is muted (overrides volume → shows the muted glyph). */
  muted: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function VolumeFlash({
  flash,
}: {
  /** Current volume signal, or null when nothing is showing. */
  flash: VolumeFlashState | null;
}): React.JSX.Element | null {
  if (flash === null) return null;

  const pct = Math.round(flash.volume * 100);
  const showMuted = flash.muted || pct === 0;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 z-[15] flex justify-center pt-[4%]"
    >
      <span
        data-testid="player-volume-flash"
        data-volume={showMuted ? "muted" : String(pct)}
        className="flex items-center gap-2 rounded-lg bg-black/70 px-3.5 py-2 text-white"
      >
        <VolumeGlyph muted={flash.muted} volume={flash.volume} className="size-6" />
        <span className="min-w-[3ch] text-center text-[15px] font-semibold tabular-nums">
          {showMuted ? "Muted" : `${pct}%`}
        </span>
      </span>
    </div>
  );
}
