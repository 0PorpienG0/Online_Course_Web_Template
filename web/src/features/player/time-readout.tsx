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
//   loadedmetadata → duration, currentTime
//   durationchange → duration

import { useEffect, useState } from "react";
import type React from "react";
import { formatTime } from "./format-time";

export interface TimeReadoutProps {
  /** Ref to the live <video> element. Read directly for high-freq values. */
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

/**
 * Inline "currentTime / duration" readout for the control bar.
 * Isolated subscriber so the 4×/sec timeupdate re-renders stay scoped to this
 * leaf (decision D6) while still rendering inline in the button row.
 */
export function TimeReadout({ videoRef }: TimeReadoutProps): React.JSX.Element {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    function onTimeUpdate() {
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
      video.removeEventListener("loadedmetadata", onMetadata);
      video.removeEventListener("durationchange", onDurationChange);
    };
  }, [videoRef]);

  return (
    <span className="shrink-0 px-2 text-[13px] tabular-nums text-white">
      {formatTime(currentTime)} / {formatTime(duration)}
    </span>
  );
}
