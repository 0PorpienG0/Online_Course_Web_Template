// Lane D — usePlayerControls: video element → React state bridge + gated commands.
//
// Design principles:
//
//   1. The <video> element is the single source of truth for all media state.
//      React state MIRRORS the element; it never drives it. Listeners translate
//      native media events into state updates so the UI reflects the element.
//
//   2. currentTime and buffered are deliberately absent from the mirrored state.
//      They update at 4 Hz (timeupdate) or more and must NOT cause this hook's
//      subscribers to re-render. The Scrubber component reads them directly from
//      the video ref. (Decision D6.)
//
//   3. Commands are fail-closed. The `canPlay` flag gates play-class commands.
//      Reaching for a null ref is always a silent no-op — never a throw.
//
//   4. AbortError swallow lives here and only here. When video.play() rejects
//      with a DOMException whose name is "AbortError" the error is swallowed
//      silently (this is the browser's normal behaviour when play is interrupted
//      by a subsequent load or pause before the play promise settled). Every
//      other rejection is forwarded to console.warn. (Decision D4.)
//
//   5. canPlay is stored in a ref so closures created by useMemo/useCallback
//      always read the live value; the gate flips without tearing down and
//      rebuilding the command objects.

"use client";

import {
  useRef,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import type React from "react";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * Mirrored media state. Updated by native event listeners on the <video>
 * element. No high-frequency fields (currentTime, buffered) — those live
 * on the element itself and are read directly by consumers via the ref.
 */
export interface PlayerControlsState {
  /** true while the video is playing (play/playing events); false on pause/ended. */
  isPlaying: boolean;
  /**
   * Video duration in seconds as reported by the element after loadedmetadata /
   * durationchange. 0 when unknown or when video.duration is NaN.
   */
  duration: number;
  /** Volume level in [0, 1]. Mirrors video.volume on volumechange. */
  volume: number;
  /** Whether the element is muted. Mirrors video.muted on volumechange. */
  muted: boolean;
  /**
   * true while the browser is stalled fetching data (waiting / stalled
   * events); cleared to false by playing / canplaythrough.
   */
  isBuffering: boolean;
}

/**
 * Gated imperative commands exposed to the control bar. Commands are
 * stable across renders (useMemo + useCallback) so consumers can safely
 * spread them into event handlers without triggering extra renders.
 */
export interface PlayerControls {
  /** Conditionally start playback. No-op when canPlay is false or video is already playing. */
  togglePlay(): void;
  /** Start playback if canPlay; swallows AbortError. No-op when canPlay false. */
  play(): void;
  /**
   * Fix 2 — two-stage best-effort autoplay. Tries `video.play()` UNMUTED
   * first. If the browser's autoplay policy rejects it (most commonly a
   * `NotAllowedError`), forces `video.muted = true` and retries once. No-op
   * (resolves `"blocked"` immediately, no attempt made) when canPlay is false
   * or the ref is null — callers should already be gating on canPlay, this is
   * just belt-and-suspenders symmetry with the other gated commands.
   *
   * Resolves:
   *   "played"  — unmuted play succeeded, no fallback needed.
   *   "muted"   — unmuted play was blocked; the muted retry succeeded.
   *   "blocked" — both attempts were rejected (or the command no-opped).
   *
   * Never rejects — every rejection path is caught internally so callers can
   * safely `.then()` without a `.catch`.
   */
  attemptAutoplay(): Promise<"played" | "muted" | "blocked">;
  /** Pause playback. Always allowed (not gated by canPlay). */
  pause(): void;
  /**
   * Seek to an absolute position in seconds. Clamped to [0, duration].
   * No-op when canPlay is false or ref is null.
   */
  seek(seconds: number): void;
  /**
   * Seek relative to the current position. No-op when canPlay is false.
   * Reads currentTime directly from the element (not from React state).
   */
  seekBy(delta: number): void;
  /**
   * Set volume. Clamped to [0, 1]. Always allowed. When v > 0 the element
   * is also unmuted so the volume change is immediately audible.
   */
  setVolume(v: number): void;
  /** Flip video.muted. Always allowed. */
  toggleMute(): void;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Bridge between the native <video> element and React state + gated commands.
 *
 * @param videoRef   A ref whose `.current` is the <video> element (or null
 *                   before mount / after unmount).
 * @param opts       `canPlay` — gates play-class and seek commands. Read via a
 *                   ref internally so the gate can flip without recreating closures.
 */
export function usePlayerControls(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  opts: { canPlay: boolean },
): { state: PlayerControlsState; controls: PlayerControls } {
  // ------------------------------------------------------------------
  // Mirrored state
  // ------------------------------------------------------------------

  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(1);
  const [muted, setMuted] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);

  // ------------------------------------------------------------------
  // Live canPlay ref (D4 / D6 — gate never stales in closures)
  // ------------------------------------------------------------------

  const canPlayRef = useRef(opts.canPlay);
  // Keep in sync after each commit. Commands are only ever invoked from event
  // handlers (which run after commit), so the one-render lag is never observable.
  useEffect(() => {
    canPlayRef.current = opts.canPlay;
  });

  // ------------------------------------------------------------------
  // Event-listener mount effect
  //
  // Reads videoRef.current at mount time. The ref is expected to be
  // populated by then (the caller renders <video ref={videoRef} /> and
  // the hook lives in the same component or a descendant).
  // ------------------------------------------------------------------

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // --- State mirror handlers ---

    const onPlay = () => setIsPlaying(true);
    const onPlaying = () => {
      setIsPlaying(true);
      setIsBuffering(false);
    };
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);

    const onDurationChange = () => {
      const d = video.duration;
      setDuration(Number.isNaN(d) ? 0 : d);
    };

    const onVolumeChange = () => {
      setVolumeState(video.volume);
      setMuted(video.muted);
    };

    const onWaiting = () => setIsBuffering(true);
    const onStalled = () => setIsBuffering(true);
    const onCanPlayThrough = () => setIsBuffering(false);

    // --- Register ---

    video.addEventListener("play", onPlay);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onEnded);
    video.addEventListener("loadedmetadata", onDurationChange);
    video.addEventListener("durationchange", onDurationChange);
    video.addEventListener("volumechange", onVolumeChange);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("stalled", onStalled);
    video.addEventListener("canplaythrough", onCanPlayThrough);

    // --- Cleanup ---

    return () => {
      video.removeEventListener("play", onPlay);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("loadedmetadata", onDurationChange);
      video.removeEventListener("durationchange", onDurationChange);
      video.removeEventListener("volumechange", onVolumeChange);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("stalled", onStalled);
      video.removeEventListener("canplaythrough", onCanPlayThrough);
    };
    // Intentionally depend only on the ref object itself (stable). If the
    // caller swaps the underlying element they should also swap the ref.
  }, [videoRef]);

  // ------------------------------------------------------------------
  // Commands
  // ------------------------------------------------------------------

  /** Internal play — gated by canPlayRef. AbortError is swallowed here. */
  const playInternal = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!canPlayRef.current) return;
    if (!video.paused) return; // already playing — nothing to do

    video
      .play()
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.warn("video.play() failed:", err);
      });
  }, [videoRef]);

  const play = useCallback(() => {
    playInternal();
  }, [playInternal]);

  /**
   * Fix 2 — two-stage autoplay. Deliberately does NOT go through
   * playInternal/canPlayRef's early `!video.paused` short-circuit reuse —
   * it needs the real play() promise to observe a policy rejection, which
   * playInternal's fire-and-forget `.catch` swallows. Still gated by
   * canPlayRef, matching every other play-class command.
   */
  const attemptAutoplay = useCallback((): Promise<"played" | "muted" | "blocked"> => {
    const video = videoRef.current;
    if (!video) return Promise.resolve("blocked");
    if (!canPlayRef.current) return Promise.resolve("blocked");

    return video.play().then(
      () => "played" as const,
      (err: unknown) => {
        // Unmuted attempt was blocked by the browser's autoplay policy
        // (typically NotAllowedError). Retry muted — browsers universally
        // permit muted autoplay.
        void err;
        video.muted = true;
        return video.play().then(
          () => "muted" as const,
          (err2: unknown) => {
            console.warn("video.play() (muted autoplay fallback) failed:", err2);
            return "blocked" as const;
          },
        );
      },
    );
  }, [videoRef]);

  const pause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
  }, [videoRef]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      // Gated by canPlayRef inside playInternal.
      playInternal();
    } else {
      // Pause is always allowed.
      video.pause();
    }
  }, [videoRef, playInternal]);

  const seek = useCallback(
    (seconds: number) => {
      const video = videoRef.current;
      if (!video) return;
      if (!canPlayRef.current) return;

      const dur = video.duration;
      const hasUpperBound = !Number.isNaN(dur) && isFinite(dur);

      const clamped = hasUpperBound
        ? Math.max(0, Math.min(seconds, dur))
        : Math.max(0, seconds);

      video.currentTime = clamped;
    },
    [videoRef],
  );

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video) return;
      if (!canPlayRef.current) return;
      seek(video.currentTime + delta);
    },
    [videoRef, seek],
  );

  const setVolume = useCallback(
    (v: number) => {
      const video = videoRef.current;
      if (!video) return;

      const clamped = Math.max(0, Math.min(1, v));
      video.volume = clamped;

      // Unmute when raising volume so the change is immediately audible.
      if (clamped > 0) {
        video.muted = false;
      }
    },
    [videoRef],
  );

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
  }, [videoRef]);

  // ------------------------------------------------------------------
  // Stable controls object
  // ------------------------------------------------------------------

  const controls = useMemo<PlayerControls>(
    () => ({
      togglePlay,
      play,
      attemptAutoplay,
      pause,
      seek,
      seekBy,
      setVolume,
      toggleMute,
    }),
    [togglePlay, play, attemptAutoplay, pause, seek, seekBy, setVolume, toggleMute],
  );

  // ------------------------------------------------------------------
  // State object (re-created each render, but consumers should
  // destructure or memoize if they care about referential stability)
  // ------------------------------------------------------------------

  const state = useMemo<PlayerControlsState>(
    () => ({ isPlaying, duration, volume, muted, isBuffering }),
    [isPlaying, duration, volume, muted, isBuffering],
  );

  return { state, controls };
}
