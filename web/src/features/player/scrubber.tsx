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
// The "currentTime / duration" readout used to live here, but the approved
// chrome puts it inline in the button row. It now lives in <TimeReadout>
// (time-readout.tsx) — a separate isolated subscriber that follows this same
// pattern so the 4 Hz re-renders stay scoped without forcing the readout under
// the scrubber track.

import { useEffect, useState } from "react";
import type React from "react";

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
  /**
   * Coarse-pointer (touch) device. On a phone-width player the scrubber becomes
   * the primary seek control, so its transparent hit area is grown vertically
   * (the 4px visual track is unchanged). Gated on touch so a narrow desktop
   * window keeps the precise 4px target. SSR/default false.
   */
  isTouch?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * High-frequency seek bar that subscribes directly to the video element.
 * Isolated from the rest of the player to limit 4×/sec re-renders to this
 * subtree only (decision D6).
 */
export function Scrubber({ videoRef, onSeek, disabled = false, isTouch = false }: ScrubberProps) {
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
    <div className="group/scrub relative w-full">
      {/* ---- Seek bar track + layers (broadcast: brand-red fill + knob) ----
          The track is a thin 4px bar that grows to 6px on hover, mirroring the
          familiar broadcast/YouTube scrubber feel from the approved chrome.

          NOTE: the "currentTime / duration" readout used to live here, but the
          approved chrome puts it inline in the button row. It now lives in the
          isolated <TimeReadout> leaf (see time-readout.tsx) so the 4 Hz
          re-renders stay scoped without the readout sitting under the track. */}
      <div className="relative h-1 w-full bg-white/[0.28] transition-[height] duration-150 group-hover/scrub:h-1.5">
        {/* Buffered layer (behind played) */}
        <div
          data-testid="buffered-bar"
          className="absolute inset-y-0 left-0 bg-white/40"
          style={{ width: `${bufferedPct}%` }}
        />

        {/* Played progress layer — brand red (#ff3b30) */}
        <div
          data-testid="played-bar"
          className="pointer-events-none absolute inset-y-0 left-0 bg-[#ff3b30]"
          style={{ width: `${playedPct}%` }}
        />

        {/* Playhead knob — brand red, 13px round, sits at the played edge. */}
        <div
          data-testid="scrub-knob"
          className="pointer-events-none absolute top-1/2 h-[13px] w-[13px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ff3b30]"
          style={{ left: `${playedPct}%` }}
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
          // Hit area: by default h-full matches the 4px track height. On a
          // phone-width touch player the transparent input is centered on the
          // track and grown to ~20px tall (@max-[480px]/player:h-5) so a thumb can
          // grab it — the visible 4px rail/knob above are untouched. Centered via
          // top-1/2 + -translate-y-1/2 so the taller hit zone straddles the track.
          className={`absolute left-0 top-1/2 h-full w-full -translate-y-1/2 cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed${
            isTouch ? " @max-[480px]/player:h-5" : ""
          }`}
        />
      </div>
    </div>
  );
}
