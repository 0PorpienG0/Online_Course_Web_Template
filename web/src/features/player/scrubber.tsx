"use client";

// Lane D — Scrubber: isolated high-frequency seek bar.
//
// Design rationale (decision D6):
//   currentTime updates at 4×/sec (timeupdate). Mixing that into the shared
//   PlayerControlsState would cause the entire player — watermark overlay,
//   buttons, volume — to re-render on every tick. Instead, the Scrubber owns
//   its own local state and subscribes directly to the video element's events.
//   Only the Scrubber re-renders at 4 Hz; everything else is silent.
//
// Events subscribed:
//   timeupdate     → currentTime
//   progress       → bufferedEnd (end of last buffered range)
//   loadedmetadata → duration, currentTime
//   durationchange → duration
//
// The time readout ("currentTime / duration") lives inside the Scrubber
// because currentTime is only available here.

import { useEffect, useState } from "react";
import type React from "react";
import { formatTime } from "./format-time";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ScrubberProps {
  /** Ref to the live <video> element. Read directly for high-freq values. */
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Called with the seek target in seconds when the user drags the bar. */
  onSeek(seconds: number): void;
  /** When true the range input is disabled and ignores pointer events. */
  disabled?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * High-frequency seek bar that subscribes directly to the video element.
 * Isolated from the rest of the player to limit 4×/sec re-renders to this
 * subtree only (decision D6).
 */
export function Scrubber({ videoRef, onSeek, disabled = false }: ScrubberProps) {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);

  // ---------------------------------------------------------------------------
  // Subscribe to video element events. Reads videoRef.current at mount; the
  // ref is expected to be stable across the lifetime of the Scrubber (same
  // element, same ref object).
  // ---------------------------------------------------------------------------

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    function readBuffered(): number {
      if (!video) return 0;
      const buf = video.buffered;
      if (buf.length === 0) return 0;
      return buf.end(buf.length - 1);
    }

    function onTimeUpdate() {
      if (!video) return;
      setCurrentTime(video.currentTime);
    }

    function onProgress() {
      setBufferedEnd(readBuffered());
    }

    function onMetadata() {
      if (!video) return;
      const d = video.duration;
      setDuration(isFinite(d) && !isNaN(d) ? d : 0);
      setCurrentTime(video.currentTime);
      setBufferedEnd(readBuffered());
    }

    function onDurationChange() {
      if (!video) return;
      const d = video.duration;
      setDuration(isFinite(d) && !isNaN(d) ? d : 0);
    }

    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("progress", onProgress);
    video.addEventListener("loadedmetadata", onMetadata);
    video.addEventListener("durationchange", onDurationChange);

    // Seed initial values from the element in case it already has metadata
    // (e.g. the component mounts after loadedmetadata already fired).
    const d = video.duration;
    if (isFinite(d) && !isNaN(d)) {
      setDuration(d);
    }
    setCurrentTime(video.currentTime);
    setBufferedEnd(readBuffered());

    return () => {
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("progress", onProgress);
      video.removeEventListener("loadedmetadata", onMetadata);
      video.removeEventListener("durationchange", onDurationChange);
    };
  }, [videoRef]);

  // ---------------------------------------------------------------------------
  // Derived percentages for the visual layers.
  // Guard against division by zero when duration is 0.
  // ---------------------------------------------------------------------------

  const playedPct = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (bufferedEnd / duration) * 100 : 0;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="relative flex flex-1 flex-col gap-0.5">
      {/* ---- Seek bar track + layers ---- */}
      <div className="relative h-1.5 w-full rounded-full bg-white/20">
        {/* Buffered layer (behind played) */}
        <div
          data-testid="buffered-bar"
          className="absolute inset-y-0 left-0 rounded-full bg-white/30"
          style={{ width: `${bufferedPct}%` }}
        />

        {/* Played progress layer */}
        <div
          data-testid="played-bar"
          className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-primary"
          style={{ width: `${playedPct}%` }}
        />

        {/* Accessible range input — overlaid on the visual track */}
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={duration || 0}
          value={currentTime}
          step="any"
          disabled={disabled}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
        />
      </div>

      {/* ---- Time readout ---- */}
      <div className="flex items-center text-[0.65rem] tabular-nums text-muted-foreground">
        <span>{formatTime(currentTime)} / {formatTime(duration)}</span>
      </div>
    </div>
  );
}
