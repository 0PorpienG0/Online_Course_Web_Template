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
//
// Decision D2 — Seek = commit-on-release:
//   React's onChange prop maps to the DOM "input" event (fires every tick
//   during a drag). To avoid seek-thrash (dozens of video.currentTime writes
//   per drag), onChange only updates local dragValue state; the single real
//   onSeek call fires on pointer/key/touch release.
//
// Seek-preview thumbnails (subtask 3):
//   The Scrubber accepts an optional `thumbnailFor` resolver that maps a
//   playback time to a ThumbnailFrame crop descriptor (or null). The Scrubber
//   is fully format-agnostic — it never knows about Bunny, VTT, or sprite sheets.
//   Desktop hover is rAF-throttled via a cancel-and-reschedule pattern: each
//   pointermove cancels the previous rAF and schedules a fresh one, so many
//   rapid moves coalesce into at most one setState per animation frame. The
//   same unified preview card serves both desktop hover and touch drag (drag
//   takes precedence). When `thumbnailFor` is absent or returns null the card
//   shows only the timestamp (fail-soft — matches the old scrub-bubble).

import { useEffect, useRef, useState } from "react";
import type React from "react";
import { formatTime } from "./format-time";
import type { ThumbnailFrame } from "./thumbnail-frame";
import { useHeldThumbnail } from "./use-held-thumbnail";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Half the preview card's width in px. The thumbnail box is a fixed `w-40`
 * (160px), so its half-width is 80px. Used to clamp the card's `left` so it
 * never overflows past the track edges (YouTube-style edge behaviour): the card
 * is centered via `-translate-x-1/2`, so clamping `left` to
 * `[PREVIEW_HALF_W, 100% − PREVIEW_HALF_W]` keeps the card's left/right edge
 * pinned to the track end at the extremes instead of hanging half off-frame.
 *
 * The track itself is inset 12px (the control bar's `px-3`) from the player
 * frame, so the clamped card sits a small, even gutter in from the edge — no
 * extra margin constant needed. The timestamp-only fail-soft card (no sprite)
 * is narrower than 160px, so this over-clamps it slightly; that's cosmetic and
 * only shows when sprites fail to load.
 */
const PREVIEW_HALF_W = 80;

/**
 * CSS `left` value for the preview card at a given track fraction.
 *
 * `pct` is in percentage units (0–100) — the card's raw position along the
 * track. Wrapping it in `clamp(PREVIEW_HALF_W, pct%, 100% − PREVIEW_HALF_W)`
 * keeps the centered card (`-translate-x-1/2`) from overflowing past either
 * track edge: at the extremes its edge pins to the track end instead. The
 * browser resolves `100%` and the `clamp` at paint time, so no runtime width
 * measurement is needed and it is SSR-safe.
 *
 * Exported (and unit-tested directly) because jsdom's CSS parser drops
 * `clamp()` from the `left` property, so the value can't be asserted via the
 * rendered DOM — only as a pure string.
 */
export function previewCardLeft(pct: number): string {
  return `clamp(${PREVIEW_HALF_W}px, ${pct}%, calc(100% - ${PREVIEW_HALF_W}px))`;
}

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
  /**
   * Resolves a playback time (seconds) to a ThumbnailFrame crop descriptor, or
   * null when no frame is available. Supplied by CoursePlayer's useThumbnailTrack
   * hook. When omitted, or when it returns null, the Scrubber shows only the
   * timestamp bubble it already has (fail-soft). The Scrubber stays
   * format-agnostic — it never knows about Bunny, VTT, or sprites.
   */
  thumbnailFor?: (time: number) => ThumbnailFrame | null;
  /**
   * Returns the token-signed neighbor sprite-sheet URLs to prefetch for a given
   * playback time. Supplied by CoursePlayer's useThumbnailPrefetch hook.
   * Optional and fail-soft: when absent the Scrubber skips prefetching.
   * Mirrors the shape of thumbnailFor — same optional/fail-soft contract.
   */
  prefetchUrlsFor?: (time: number) => string[];
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * High-frequency seek bar that subscribes directly to the video element.
 * Isolated from the rest of the player to limit 4×/sec re-renders to this
 * subtree only (decision D6).
 */
export function Scrubber({
  videoRef,
  onSeek,
  disabled = false,
  isTouch = false,
  thumbnailFor,
  prefetchUrlsFor,
}: ScrubberProps) {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);

  // D2 — commit-on-release drag state.
  const [dragValue, setDragValue] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  // ---------------------------------------------------------------------------
  // Desktop hover state for seek-preview thumbnails.
  //   pct  — 0…1 fraction along the track (NOT a percentage).
  //   time — resolved playback time in seconds.
  // Null when the pointer is not over the track.
  // ---------------------------------------------------------------------------
  const [hoverState, setHoverState] = useState<{ pct: number; time: number } | null>(null);

  // rAF-throttle refs.
  //   pendingHoverRef — latest computed hover value waiting to be flushed to
  //                     state; updated on every pointermove.
  //   rafIdRef        — id of the currently scheduled rAF (null = none pending).
  //                     Used to cancel-and-reschedule on each move, and to
  //                     cancel on pointer-leave / unmount.
  //
  // cancel-and-reschedule throttle: each pointermove cancels the previous rAF
  // and schedules a fresh one. Many rapid moves in one frame collapse into a
  // single setState, because only the last scheduled rAF fires — the rest are
  // cancelled before they can run. The callback reads pendingHoverRef (always
  // the most recent value) so no intermediate positions are ever lost in the
  // sense that matters: the final resting position is always correct.
  const pendingHoverRef = useRef<{ pct: number; time: number } | null>(null);
  const rafIdRef = useRef<number | null>(null);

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

    // Authoritative correction after a seek completes. The element may land
    // slightly off the requested position (keyframe snap), so mirror its real
    // currentTime here. Also refreshes the buffered range after the seek.
    function onSeeked() {
      if (!video) return;
      setCurrentTime(video.currentTime);
      setBufferedEnd(readBuffered());
    }

    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("progress", onProgress);
    video.addEventListener("loadedmetadata", onMetadata);
    video.addEventListener("durationchange", onDurationChange);
    video.addEventListener("seeked", onSeeked);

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
      video.removeEventListener("seeked", onSeeked);
    };
  }, [videoRef]);

  // Cancel any in-flight rAF on unmount to prevent stale state updates after
  // the component tree has been torn down.
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []); // empty deps: cleanup only on unmount

  // ---------------------------------------------------------------------------
  // D2 — Release handlers: commit the drag value as a single real seek.
  // ---------------------------------------------------------------------------

  function commitSeek() {
    if (!isDragging) return;
    onSeek(dragValue);
    // Optimistic update: hold the fill at the released position immediately so
    // there is no one-frame snap-back to the stale React currentTime state while
    // waiting for the next timeupdate (or the authoritative `seeked` event).
    setCurrentTime(dragValue);
    setIsDragging(false);
  }

  // Abandon an interrupted drag (pointer/touch cancel, or focus loss mid-drag —
  // e.g. a system gesture or alt-tab). Without this, isDragging stays true and
  // the scrubber freezes at dragValue while never committing a seek. Cancelling
  // resets to live currentTime rather than seeking to an unintended spot.
  function cancelDrag() {
    setIsDragging(false);
  }

  // ---------------------------------------------------------------------------
  // Hover handlers — desktop seek-preview thumbnails.
  //
  // rAF throttle (cancel-and-reschedule):
  //   On each pointermove we (1) stash the latest pct/time into pendingHoverRef
  //   and (2) cancel the old rAF (if any) then schedule a fresh one. When the
  //   rAF fires it reads pendingHoverRef — always the most recent value — and
  //   flushes it to hoverState. If N events arrive in one frame, N-1 rAFs are
  //   cancelled and only one setState runs. This matches the YouTube-style
  //   "smooth but not spammy" update rate.
  //
  // Guard: skip when duration is zero (metadata not yet loaded) or disabled.
  // ---------------------------------------------------------------------------

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (duration <= 0 || disabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const rawPct = (e.clientX - rect.left) / rect.width;
    const pct = Math.max(0, Math.min(1, rawPct));
    pendingHoverRef.current = { pct, time: pct * duration };

    // Cancel any rAF already in the queue and schedule a fresh one so the
    // most-recent pointer position is always what gets committed to state.
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
    }
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      setHoverState(pendingHoverRef.current);
    });
  }

  function handlePointerLeave() {
    // Cancel any pending rAF so a stale hover value does not appear after
    // the pointer has already left the track.
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    pendingHoverRef.current = null;
    setHoverState(null);
  }

  // ---------------------------------------------------------------------------
  // Derived percentages for the visual layers.
  // While dragging, drive layers from dragValue so the knob/fill follow the
  // thumb and do not snap back to live currentTime on the next 4 Hz tick.
  // Guard against division by zero when duration is 0.
  // ---------------------------------------------------------------------------

  const displayTime = isDragging ? dragValue : currentTime;
  const playedPct = duration > 0 ? (displayTime / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (bufferedEnd / duration) * 100 : 0;

  // ---------------------------------------------------------------------------
  // Preview card: active position (dragging or hovering).
  //
  // Dragging takes precedence over hover — touch devices have no hover and the
  // card rides the knob during a drag. `pct` is in [0, 100] (percentage units)
  // so it can be used directly in the `left` style alongside playedPct.
  // ---------------------------------------------------------------------------

  const activePreview: { pct: number; time: number } | null = isDragging
    ? { pct: playedPct, time: dragValue }
    : hoverState !== null
      ? { pct: hoverState.pct * 100, time: hoverState.time }
      : null;

  // Hold-last thumbnail: never blanks mid-gesture; decodes new sprite sheets before
  // swapping, eliminating the one-frame black flicker on sheet boundaries.
  // requestedFrame is the live resolver output; displayed is what actually paints.
  const requestedFrame: ThumbnailFrame | null =
    activePreview !== null && thumbnailFor !== undefined
      ? thumbnailFor(activePreview.time)
      : null;
  // Separate primitive so the prefetch expression reads only a stable scalar.
  const activePreviewTime = activePreview !== null ? activePreview.time : undefined;
  // Prefetch URL array — recomputed plainly each render. Not memoized: the
  // React Compiler lint pass (react-hooks/preserve-manual-memoization) refuses
  // to preserve a manual useMemo here, and memoization is unnecessary anyway.
  // useHeldThumbnail's prefetch effect dedups every URL through warmedUrlsRef
  // (a Set), so re-running it with a fresh array identity is an idempotent no-op
  // loop over at most two strings — the token is stable within a single gesture.
  const prefetchUrls =
    activePreviewTime !== undefined && prefetchUrlsFor
      ? prefetchUrlsFor(activePreviewTime)
      : [];
  const displayed = useHeldThumbnail({
    active: activePreview !== null,
    frame: requestedFrame,
    prefetchUrls,
  });
  // Scale factor: map native tile width (e.g. 300 px) down to display width (160px = w-40).
  const scale = displayed !== null ? 160 / displayed.w : 1;

  // ---------------------------------------------------------------------------
  // Cold-start reserved box (no layout jump).
  //
  // Geometry is synchronous: requestedFrame.w/h are known the instant a frame is
  // expected, long before img.decode() resolves and `displayed` becomes non-null.
  // So we reserve the thumbnail box at its final size from whichever frame is
  // available (displayed preferred — it shares the same constant tile dims as
  // requestedFrame, so the size is identical either way) and fill it with a quiet
  // skeleton until the decoded crop hard-swaps in. The card never resizes when
  // the image pops in. The box is keyed on requestedFrame (not displayed) so it
  // appears immediately on a cold hover.
  // ---------------------------------------------------------------------------
  const boxFrame = displayed ?? requestedFrame;
  const boxHeight =
    boxFrame !== null ? `${boxFrame.h * (160 / boxFrame.w)}px` : "0px";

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
          re-renders stay scoped without the readout sitting under the track.

          onPointerMove / onPointerLeave drive the rAF-throttled hoverState for
          the desktop seek-preview card. Events bubble from the overlaid input,
          so the hover tracks the pointer wherever it moves across the track. */}
      <div
        className={`relative h-1 w-full rounded-full bg-white/[0.28] transition-[height] duration-150 group-hover/scrub:h-1.5 ${
          // Phone player has no hover state, so render the track at the hover
          // size (6px) by default. Same isTouch + container-query gate as the
          // hit area below, so visible size and touch target stay aligned.
          isTouch ? " @max-[480px]/player:h-1.5" : ""
        }`}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        {/* Buffered layer (behind played) */}
        <div
          data-testid="buffered-bar"
          className="absolute inset-y-0 left-0 rounded-full bg-white/40"
          style={{ width: `${bufferedPct}%` }}
        />

        {/* Played progress layer — brand red (#ff3b30) */}
        <div
          data-testid="played-bar"
          className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-[#ff3b30]"
          style={{ width: `${playedPct}%` }}
        />

        {/* Playhead knob — brand red, 13px round, sits at the played edge.
            Grows to 17px on scrubber hover (mirrors the track's hover growth)
            so the grab target reads bigger when the user reaches for it. On a
            phone player (no hover) it renders at that 17px size by default —
            same isTouch + container-query gate as the track and hit area. */}
        <div
          data-testid="scrub-knob"
          className={`pointer-events-none absolute top-1/2 h-[13px] w-[13px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ff3b30] transition-[height,width] duration-150 group-hover/scrub:h-[17px] group-hover/scrub:w-[17px] ${
            isTouch
              ? " @max-[480px]/player:h-[17px] @max-[480px]/player:w-[17px]"
              : ""
          }`}
          style={{ left: `${playedPct}%` }}
        />

        {/* ---- Unified preview card (replaces the bare scrub-bubble) ----
            Shown while dragging (touch path, card rides the knob) OR hovering
            (desktop, card follows the pointer). Dragging takes precedence.
            Folds the old timestamp bubble into one card that optionally shows
            a thumbnail frame above the caption.

            Edge clamping (YouTube-style): the card is centered via
            `-translate-x-1/2`, so a bare `left: ${pct}%` lets it hang half
            off-frame near the track ends. We clamp `left` to
            `[PREVIEW_HALF_W, 100% − PREVIEW_HALF_W]` so the card's edge stops
            on the track end instead. Pure CSS — `100%` resolves to the track's
            rendered width at paint time, so no JS measurement is needed and the
            expression is SSR/jsdom-safe (clamp is computed by the browser, not
            React). The card half-width is the fixed 160px thumbnail's 80px.

            Both the thumbnail div and the timestamp caption carry
            `data-testid` attributes so tests can assert on them independently:
              scrub-thumb  — the CSS-cropped frame div (absent when no frame available)
              scrub-bubble — the timestamp caption (present in ALL card states)
            This keeps the SC8/SC9 bubble tests working regardless of whether a
            thumbnail resolver is wired up. */}
        {activePreview !== null && (
          <div
            className="pointer-events-none absolute -translate-x-1/2 overflow-hidden rounded-md bg-black/80 shadow-lg ring-1 ring-white/10"
            style={{
              left: previewCardLeft(activePreview.pct),
              bottom: "calc(100% + 8px)",
            }}
          >
            {/* Reserved thumbnail box — rendered whenever a frame is EXPECTED
                (requestedFrame !== null), at its final size (w-40 = 160px wide,
                height from the synchronous geometry). On a cold hover the decoded
                pixels are not ready yet, so a quiet skeleton fills the box; once
                img.decode() resolves the crop hard-swaps in. Reserving the box up
                front means the card never resizes when the image pops in. */}
            {requestedFrame !== null && (
              <div
                data-testid="scrub-thumb-box"
                className="relative block w-40"
                style={{ height: boxHeight }}
              >
                {displayed !== null ? (
                  /* Decoded crop — CSS background crop of the 6×6 Bunny sprite
                     sheet. Keyed on the URL so the browser re-fetches only when
                     crossing into a new sheet. background-image + position/size
                     crop the tile at display width. No <img>: browsers don't crop
                     via media fragments, and next/image needs a fixed size or
                     custom loader. */
                  <div
                    key={displayed.url}
                    data-testid="scrub-thumb"
                    className="absolute inset-0"
                    style={{
                      backgroundImage: `url("${displayed.url}")`,
                      backgroundRepeat: "no-repeat",
                      // Full 6×6 sheet scaled to display size; x/y offset crops to the right tile.
                      backgroundSize: `${6 * displayed.w * scale}px ${6 * displayed.h * scale}px`,
                      backgroundPosition: `${-displayed.x * scale}px ${-displayed.y * scale}px`,
                    }}
                  />
                ) : (
                  /* Quiet skeleton — a faint fill with a gentle pulse (no spinner)
                     while the first sheet decodes. Fills the already-reserved box. */
                  <div
                    data-testid="scrub-thumb-skeleton"
                    className="absolute inset-0 animate-pulse bg-white/[0.06]"
                  />
                )}
              </div>
            )}

            {/* Timestamp caption — always present so SC8/SC9 assertion on
                data-testid="scrub-bubble" works with or without a thumbnail. */}
            <div
              data-testid="scrub-bubble"
              className="px-1.5 py-0.5 text-center text-xs text-white"
            >
              {formatTime(activePreview.time)}
            </div>
          </div>
        )}

        {/* Accessible range input — overlaid on the visual track */}
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={duration || 0}
          value={isDragging ? dragValue : currentTime}
          step="any"
          disabled={disabled}
          // D2 — onChange fires on every drag tick (DOM "input" event).
          // Only update local drag state; never call onSeek here.
          onChange={(e) => {
            setDragValue(Number(e.target.value));
            setIsDragging(true);
          }}
          // D2 — Release events commit the single real seek.
          onPointerUp={commitSeek}
          onKeyUp={commitSeek}
          onTouchEnd={commitSeek}
          // D2 — Interrupted drag: abandon without seeking (no stuck knob).
          onPointerCancel={cancelDrag}
          onTouchCancel={cancelDrag}
          onBlur={cancelDrag}
          // Hit area: by default h-full matches the 4px track height. On a
          // phone-width touch player the transparent input is centered on the
          // track and grown to ~20px tall (@max-[480px]/player:h-5) so a thumb can
          // grab it — the visible 4px rail/knob above are untouched. Centered via
          // top-1/2 + -translate-y-1/2 so the taller hit zone straddles the track.
          // Thumb-zeroing (geometry unification): a native range input insets its
          // usable track by half the thumb width on each end, so clientX→value is
          // NOT linear edge-to-edge. Every custom layer here (knob, fill, preview
          // card) positions in full-width value/duration % space, and the hover
          // bubble maps the cursor across the full rect width. With a normal thumb
          // those geometries disagree by up to half a thumb width — on a long video,
          // seconds — so the bubble/knob/card jump on press-down and the committed
          // time lands short of where the preview pointed. Shrinking the (already
          // invisible, opacity-0) thumb to ~0 makes the browser map clientX→value
          // linearly across the full width, so the native value and every custom
          // layer share ONE mapping. -webkit needs appearance-none before width is
          // honored; -moz needs border-0 or Firefox keeps a default thumb border
          // width. Pure CSS — no JS logic change, no measurement.
          className={`absolute left-0 top-1/2 h-full w-full -translate-y-1/2 cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-0 [&::-webkit-slider-thumb]:w-px [&::-moz-range-thumb]:h-0 [&::-moz-range-thumb]:w-px [&::-moz-range-thumb]:border-0 ${
            isTouch ? " @max-[480px]/player:h-5" : ""
          }`}
        />
      </div>
    </div>
  );
}
