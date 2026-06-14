"use client";

// Lane D — ControlBar: presentational video control bar.
//
// Renders all controls that live in the bottom bar of the player:
//   play/pause · volume (mute + slider) · Scrubber (flex-1) ·
//   speed pill+popover · fullscreen
//
// What it does NOT own (belongs to the parent CoursePlayer or a later agent):
//   • auto-hide logic
//   • keyboard shortcut handling
//   • centred buffering spinner
//   • pseudo-fullscreen exit overlay
//
// Speed control (decision D-UI-3):
//   A single pill button shows the active rate. Clicking opens an anchored
//   popover with five options. Selecting an option calls onPlaybackRateChange
//   and closes the popover.
//
// Layout: all items are in a single flex row (left → right).

import { useState } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
} from "lucide-react";
import type { PlayerControlsState, PlayerControls } from "./use-player-controls";
import type { UseFullscreenResult } from "./use-fullscreen";
import { Scrubber } from "./scrubber";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SPEED_OPTIONS = [0.5, 1, 1.25, 1.5, 2] as const;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ControlBarProps {
  /** Passed straight through to <Scrubber> for direct video element reads. */
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Mirrored media state from usePlayerControls. */
  state: PlayerControlsState;
  /** Gated imperative commands from usePlayerControls. */
  controls: PlayerControls;
  /** Fullscreen state + commands from useFullscreen. */
  fullscreen: UseFullscreenResult;
  /**
   * Gates the play button and the Scrubber. False until the watermark overlay
   * signals ready AND the protection status is "ok".
   */
  canPlay: boolean;
  /** Current playback rate. Shown on the pill; used to set aria-pressed. */
  playbackRate: number;
  /** Called when the user selects a speed option from the popover. */
  onPlaybackRateChange(rate: number): void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Presentational bottom control bar for the course player.
 *
 * Accepts all state and callbacks as props so it can be rendered and tested
 * in isolation without a real video element or player hooks.
 */
export function ControlBar({
  videoRef,
  state,
  controls,
  fullscreen,
  canPlay,
  playbackRate,
  onPlaybackRateChange,
}: ControlBarProps): React.JSX.Element {
  // Speed popover open/closed state — local UI state only.
  const [speedOpen, setSpeedOpen] = useState(false);

  // Derived: muted OR volume at zero both show the "muted" icon / Unmute label.
  const isMuted = state.muted || state.volume === 0;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="relative flex w-full items-center gap-2 bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pt-4">

      {/* ---- Play / Pause ---- */}
      <button
        type="button"
        aria-label={state.isPlaying ? "Pause" : "Play"}
        disabled={!canPlay}
        onClick={controls.togglePlay}
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {state.isPlaying ? (
          <Pause className="size-4" aria-hidden />
        ) : (
          <Play className="size-4" aria-hidden />
        )}
      </button>

      {/* ---- Mute button ---- */}
      <button
        type="button"
        aria-label={isMuted ? "Unmute" : "Mute"}
        onClick={controls.toggleMute}
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30"
      >
        {isMuted ? (
          <VolumeX className="size-4" aria-hidden />
        ) : (
          <Volume2 className="size-4" aria-hidden />
        )}
      </button>

      {/* ---- Volume slider ---- */}
      <input
        type="range"
        aria-label="Volume"
        min={0}
        max={1}
        step={0.05}
        value={state.muted ? 0 : state.volume}
        onChange={(e) => controls.setVolume(Number(e.target.value))}
        className="w-20 shrink-0 cursor-pointer accent-white"
      />

      {/* ---- Scrubber (flex-1 → takes remaining width) ---- */}
      <Scrubber
        videoRef={videoRef}
        onSeek={controls.seek}
        disabled={!canPlay}
      />

      {/* ---- Speed pill + popover ---- */}
      <div className="relative shrink-0">
        <button
          type="button"
          aria-label="Speed"
          aria-haspopup="true"
          aria-expanded={speedOpen}
          onClick={() => setSpeedOpen((prev) => !prev)}
          className="rounded bg-white/20 px-2 py-0.5 text-xs text-white transition-colors hover:bg-white/30"
        >
          {playbackRate}×
        </button>

        {speedOpen && (
          <div className="absolute bottom-full right-0 mb-1 flex flex-col overflow-hidden rounded-md border border-border bg-background shadow-lg">
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                aria-label={`Set speed to ${rate}`}
                aria-pressed={rate === playbackRate}
                onClick={() => {
                  onPlaybackRateChange(rate);
                  setSpeedOpen(false);
                }}
                className={`px-4 py-1.5 text-left text-sm transition-colors hover:bg-muted ${
                  rate === playbackRate
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground"
                }`}
              >
                {rate}×
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ---- Fullscreen button ---- */}
      <button
        type="button"
        aria-label={
          fullscreen.isFullscreen ? "Exit fullscreen" : "Enter fullscreen"
        }
        onClick={fullscreen.toggle}
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30"
      >
        {fullscreen.isFullscreen ? (
          <Minimize className="size-4" aria-hidden />
        ) : (
          <Maximize className="size-4" aria-hidden />
        )}
      </button>
    </div>
  );
}
