"use client";

// Lane D — TimeReadout: isolated "currentTime / duration" display.
//
// Design rationale (decision D6):
//   currentTime updates at 4×/sec (timeupdate). To match the approved
//   "Broadcast, remixed" chrome the readout sits inline in the control-bar
//   button row — but if ControlBar held currentTime, the entire bar (buttons,
//   volume, gear menu) would re-render four times a second. Instead this is a
//   tiny leaf that subscribes directly to the video element, exactly like the
//   Scrubber. Only this <span> re-renders at 4 Hz; the rest of the bar is silent.
//
// Events subscribed:
//   timeupdate     → currentTime
//   seeking        → currentTime (immediate jump on seek; browsers defer
//                    timeupdate on a seek into unbuffered video until it resolves)
//   seeked         → currentTime (authoritative landed position after a seek)
//   loadedmetadata → duration, currentTime
//   durationchange → duration

import { useEffect, useState } from "react";
import type React from "react";
import { formatTime } from "./format-time";

export interface TimeReadoutProps {
  /** Ref to the live <video> element. Read directly for high-freq values. */
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /**
   * Readout-follows-the-drag override. While the user scrubs, the floating
   * bubble shows the drag target but the bar's left value would otherwise show
   * the stale playback position — two numbers that disagree and read as a bug.
   * ControlBar lifts the Scrubber's live drag value (via onScrubPreview) and
   * feeds it back here: when non-null it overrides the LEFT value only; the
   * `/ duration` side stays video-driven. Null/omitted → today's behaviour
   * (currentTime). Nullish-coalesced so a legitimate previewTime of 0 (seek to
   * the very start) still overrides rather than falling through.
   */
  previewTime?: number | null;
}

/**
 * Inline "currentTime / duration" readout for the control bar.
 * Isolated subscriber so the 4×/sec timeupdate re-renders stay scoped to this
 * leaf (decision D6) while still rendering inline in the button row.
 */
export function TimeReadout({ videoRef, previewTime }: TimeReadoutProps): React.JSX.Element {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    function onTimeUpdate() {
      if (!video) return;
      setCurrentTime(video.currentTime);
    }

    // Immediate time-on-seek: `seeking` carries the clamped target the instant a
    // seek is assigned (before the segment loads), and `seeked` mirrors the real
    // landed position after a keyframe snap. Both just read currentTime.
    function onSeek() {
      if (!video) return;
      setCurrentTime(video.currentTime);
    }

    function onMetadata() {
      if (!video) return;
      const d = video.duration;
      setDuration(isFinite(d) && !isNaN(d) ? d : 0);
      setCurrentTime(video.currentTime);
    }

    function onDurationChange() {
      if (!video) return;
      const d = video.duration;
      setDuration(isFinite(d) && !isNaN(d) ? d : 0);
    }

    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("seeking", onSeek);
    video.addEventListener("seeked", onSeek);
    video.addEventListener("loadedmetadata", onMetadata);
    video.addEventListener("durationchange", onDurationChange);

    // Seed initial values in case metadata already loaded before mount.
    const d = video.duration;
    if (isFinite(d) && !isNaN(d)) {
      setDuration(d);
    }
    setCurrentTime(video.currentTime);

    return () => {
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("seeking", onSeek);
      video.removeEventListener("seeked", onSeek);
      video.removeEventListener("loadedmetadata", onMetadata);
      video.removeEventListener("durationchange", onDurationChange);
    };
  }, [videoRef]);

  // While scrubbing, previewTime overrides the left value so the bar readout
  // follows the drag instead of disagreeing with the floating bubble. Nullish
  // coalesce (not `||`) so previewTime=0 still overrides.
  const leftTime = previewTime ?? currentTime;

  return (
    <span className="shrink-0 px-2 text-[13px] tabular-nums text-white">
      {formatTime(leftTime)} / {formatTime(duration)}
    </span>
  );
}
