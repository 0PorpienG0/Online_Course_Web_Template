"use client";

// Lane D — SeekFlash: the edge-hugging "«N / N»" seek confirmation overlay.
//
// Decorative, pointer-events-none layer that confirms a discrete ±N s relative
// seek (N = the configured skip interval). It is driven by a single signal
// owned by CoursePlayer's seek choke
// point (seekByWithFlash), so EVERY relative seek — keyboard (←/→, j/l),
// control-bar Back/Forward buttons, and the touch edge double-tap — flashes
// through the same path. Continuous scrubber drags do NOT flash (they have
// their own live knob/fill feedback).
//
// The flash previously lived inside CenterControls alongside a play/pause
// flash. The play/pause flash was removed, so the seek flash was lifted here:
// the trigger now lives in CoursePlayer (outside CenterControls, since two of
// the three seek sources do), and CenterControls went back to being a pure
// gesture layer.
//
// Animation: the same `player-action-flash` keyframe (scale-up + fade-out) the
// old flash used, gated off under prefers-reduced-motion (brief static glyph).
// The `key` on the pill is bumped on every seek so the animation re-plays even
// for two same-direction seeks in a row.

import type React from "react";

/** How long the seek flash stays on screen. Single source of truth — the
 *  CoursePlayer timer that clears the signal imports this constant. */
export const SEEK_FLASH_DURATION_MS = 500;

export interface SeekFlashState {
  /** Seek direction — drives the glyph and which edge the pill hugs. */
  dir: "back" | "forward";
  /** Magnitude of the seek in seconds (the configured skip interval). */
  seconds: number;
  /** Bumped on every seek so the CSS animation re-mounts and re-plays. */
  key: number;
}

// ---------------------------------------------------------------------------
// Icons (double chevron + the configured seconds)
// ---------------------------------------------------------------------------

/** Double chevron + seconds — rewind. */
function SeekBackIcon({ seconds }: { seconds: number }) {
  return (
    <span className="flex items-center gap-1 text-[15px] font-semibold tabular-nums">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-6" aria-hidden>
        <path d="M11 7L6 12l5 5M18 7l-5 5 5 5" />
      </svg>
      {seconds}
    </span>
  );
}

/** Seconds + double chevron — fast-forward. */
function SeekForwardIcon({ seconds }: { seconds: number }) {
  return (
    <span className="flex items-center gap-1 text-[15px] font-semibold tabular-nums">
      {seconds}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-6" aria-hidden>
        <path d="M13 7l5 5-5 5M6 7l5 5-5 5" />
      </svg>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function SeekFlash({
  flash,
}: {
  /** Current flash signal, or null when nothing is showing. */
  flash: SeekFlashState | null;
}): React.JSX.Element | null {
  if (flash === null) return null;

  // prefers-reduced-motion: drop the scale/fade animation, keep a brief static
  // appearance (mirrors the old CenterControls / WatermarkOverlay handling).
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Seek flashes hug their edge: back → left, forward → right.
  const justify =
    flash.dir === "back" ? "justify-start pl-[8%]" : "justify-end pr-[8%]";

  const animStyle: React.CSSProperties = prefersReducedMotion
    ? { opacity: 0.9 }
    : { animation: `player-action-flash ${SEEK_FLASH_DURATION_MS}ms ease-out forwards` };

  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 z-[15] flex items-center ${justify}`}
    >
      <span
        // Re-mount on every seek so the animation re-plays for repeats.
        key={flash.key}
        data-testid="player-flash"
        data-flash={flash.dir === "back" ? "seek-back" : "seek-forward"}
        className="flex min-h-16 min-w-16 items-center justify-center rounded-full bg-black/55 px-4 text-white"
        style={animStyle}
      >
        {flash.dir === "back" ? (
          <SeekBackIcon seconds={flash.seconds} />
        ) : (
          <SeekForwardIcon seconds={flash.seconds} />
        )}
      </span>
    </div>
  );
}
