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
//   Pointer events drive the seek bar. On every drag tick dragValue state is
//   updated (so the knob/fill follow the pointer without seeking), and a single
//   real onSeek call fires only on pointer release (commitSeek).
//
// Custom role="slider" (C3 — iOS drag-seek fix):
//   The native <input type="range"> is replaced by a hand-rolled <div
//   role="slider"> driven by unified Pointer Events. This fixes iOS Safari
//   where a zeroed native thumb cannot be grabbed. clientX maps to seconds via
//   valueFromClientX, which reads the slider element's own getBoundingClientRect
//   for a consistent edge-to-edge linear mapping shared by all visual layers.
//   Keyboard seeking is global-only (handled in course-player.tsx, C4).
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

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type React from "react";
import { formatTime } from "./format-time";
import type { ThumbnailFrame } from "./thumbnail-frame";
import { useHeldThumbnail } from "./use-held-thumbnail";
import { shouldPrefetchThumbnails } from "./should-prefetch-thumbnails";
import { readConnection } from "./read-connection";
import type { NormalizedChapter } from "./chapters";
import { chapterIndexAt } from "./chapters";
import { WATCH_COPY } from "./watch-copy";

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
  /**
   * Pause-while-dragging (Feature 2). Called once at the start of a POINTER/touch
   * drag, but only if the video was playing when the drag began — wired to
   * controls.pause in ControlBar. Keyboard/button seeks never trigger it (they
   * are not pointer drags). Optional and fail-soft: absent → no pause behaviour.
   */
  onScrubPause?(): void;
  /**
   * Resume-after-drag counterpart to onScrubPause — wired to controls.play.
   * Called on release (commit) or on cancel, but only if onScrubPause fired for
   * this gesture (i.e. the video was playing when the drag began). Optional and
   * fail-soft.
   */
  onScrubResume?(): void;
  /**
   * Readout-follows-the-drag preview (the bar's left value tracks the drag).
   * Called with the live drag target on every pointer-drag tick, then held
   * STICKY at the released value through commit — it is NOT cleared on release.
   * Cleared to null on the first video event after the seek lands (timeupdate
   * OR seeked), or immediately on cancel. Hover never emits (bubble-only, like
   * YouTube/Vimeo). Wired to ControlBar's previewTime → TimeReadout. Optional
   * and fail-soft: absent → no preview lifting.
   */
  onScrubPreview?(time: number | null): void;
  /**
   * Suppress-the-center-▶ signal. Pause-on-scrub (onScrubPause) flips the play
   * mirror to paused mid-drag, which would otherwise pop the center play button
   * up over the thumbnail preview. The Scrubber lifts a `scrubbing` boolean so
   * the parent can gate the button for the whole gesture (showPlayButton =
   * !isPlaying && !scrubbing). Emits true on a POINTER/touch drag start
   * (regardless of whether the video was playing or paused when grabbed); keyboard
   * seeks never emit (no pointer drag → no pause → no button to hide). On a
   * was-paused gesture it clears (false) immediately on release/cancel; on a
   * was-playing gesture it HOLDS true through the resume and clears on the first
   * `play`/`playing` event, so the button never flashes between release and the
   * actual resume. Wired to CoursePlayer's `scrubbing` state → <CenterControls>.
   * Optional and fail-soft.
   */
  onScrubbingChange?(scrubbing: boolean): void;
  /**
   * Fires when the seek-preview card (timestamp bubble + optional thumbnail)
   * appears or disappears — true on desktop hover AND on drag, false when it
   * clears. Distinct from onScrubbingChange (which only tracks an active
   * pointer/touch DRAG, never a bare hover). Lets a parent hide sibling chrome
   * that would otherwise sit under the floating preview card (e.g. the
   * authoring Add-chapter button). Optional and fail-soft.
   */
  onPreviewActiveChange?(active: boolean): void;
  /** When true the slider div is aria-disabled and ignores pointer events. */
  disabled?: boolean;
  /**
   * Coarse-pointer (touch) device. On ANY touch device the scrubber's
   * transparent hit area is grown vertically to a 20px touch target (the 4px
   * visual track is unchanged) so a finger can grab the otherwise-tiny bar.
   * This is intentionally NOT gated on the phone-width container query: an iPad
   * or wide touch player has the same fat-finger problem as a phone, so the
   * enlarged target applies whenever the pointer is coarse. A (precise) desktop
   * pointer gets a smaller forgiving band — 12px (h-3) with -my-1 absorbing the
   * extra height so the visible 4px bar never moves — big enough not to
   * pixel-hunt, well clear of the 20px touch tier. The phone-only treatment
   * (6px visible bar, dropped transport controls) still lives behind the
   * @max-[480px]/player query elsewhere — only the hit area is widened here.
   * SSR/default false.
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
  /**
   * Normalized chapters (already duration-resolved by CoursePlayer). VISUAL-ONLY
   * segmentation: when length >= 2 the rail shows pointer-events-none interior gap
   * dividers at each chapter boundary. Empty/absent (default []) → the existing
   * continuous rail renders unchanged (Q8 fallback also yields [] until duration is
   * known). The custom role="slider" interaction layer is unaffected — dividers are
   * decoration only.
   */
  chapters?: NormalizedChapter[];
}

// ---------------------------------------------------------------------------
// Chapter gap mask
// ---------------------------------------------------------------------------

/** Half-width of each chapter-boundary gap, in CSS px (→ 2px total cut). */
const CHAPTER_GAP_HALF = "1px";

/**
 * Build a horizontal mask gradient that punches a transparent sliver through
 * the rail at every interior chapter boundary. The mask's alpha channel drives
 * masking: opaque (`#000`) keeps the rail painted; `transparent` cuts a hole so
 * the darker scrim shows through — the true YouTube-style gap (vs. a painted
 * line). One mask over the bar group cuts track bg + buffered + played at once.
 *
 * Boundaries are chapters[1..n-1].start (the first chapter starts at 0 — no
 * leading cut). Each boundary contributes a ±CHAPTER_GAP_HALF transparent band
 * with coincident hard stops for crisp edges.
 */
function buildChapterGapMask(
  chapters: NormalizedChapter[],
  duration: number,
): string {
  const stops: string[] = ["#000 0"];
  for (let i = 1; i < chapters.length; i++) {
    const pct = (chapters[i].start / duration) * 100;
    stops.push(
      `#000 calc(${pct}% - ${CHAPTER_GAP_HALF})`,
      `transparent calc(${pct}% - ${CHAPTER_GAP_HALF})`,
      `transparent calc(${pct}% + ${CHAPTER_GAP_HALF})`,
      `#000 calc(${pct}% + ${CHAPTER_GAP_HALF})`,
    );
  }
  stops.push("#000 100%");
  return `linear-gradient(to right, ${stops.join(", ")})`;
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
  onScrubPause,
  onScrubResume,
  onScrubPreview,
  onScrubbingChange,
  onPreviewActiveChange,
  disabled = false,
  isTouch = false,
  thumbnailFor,
  prefetchUrlsFor,
  chapters = [],
}: ScrubberProps) {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);

  // D2 — commit-on-release drag state.
  const [dragValue, setDragValue] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  // ---------------------------------------------------------------------------
  // Drag-state refs — shadow the isDragging/dragValue state so event handlers
  // always read the latest value without stale-closure issues. Updated in sync
  // with every setIsDragging / setDragValue call inside handlers.
  // ---------------------------------------------------------------------------
  const isDraggingRef = useRef(false);
  const dragValueRef = useRef(0);

  // ---------------------------------------------------------------------------
  // Slider element ref — used to define a `value` property on the DOM node so
  // that testing-library's fireEvent.change({ target: { value } }) can call
  // setNativeValue without throwing "element does not have a value setter".
  // The setter is intentionally a no-op: keyboard seeks are global-only (C4)
  // and there is no onChange handler on the div. The getter returns the current
  // displayTime as a string, matching the ARIA aria-valuenow attribute.
  // ---------------------------------------------------------------------------
  const sliderRef = useRef<HTMLDivElement | null>(null);

  // ---------------------------------------------------------------------------
  // Feature 2 — pause-while-dragging refs (gesture-scoped, no re-render).
  //   pointerDragRef — true between pointer DOWN and release/cancel. The
  //                    pause is gated on this so keyboard seeks (which fire
  //                    no pointerdown) never pause.
  //   scrubbingRef   — true once the current gesture has begun scrubbing. Used
  //                    to fire the pause exactly once.
  //   wasPlayingRef  — captured at scrub start; resume only happens if true.
  // ---------------------------------------------------------------------------
  const pointerDragRef = useRef(false);
  const scrubbingRef = useRef(false);
  const wasPlayingRef = useRef(false);

  // ---------------------------------------------------------------------------
  // Readout-follows-the-drag refs (onScrubPreview lifting).
  //   onScrubPreviewRef       — latest callback, so the video-event handlers
  //                             inside the [videoRef]-scoped effect can clear the
  //                             sticky preview without re-subscribing on every
  //                             prop change or capturing a stale closure.
  //   pendingPreviewClearRef  — set on commit; the next timeupdate/seeked clears
  //                             the sticky preview and resets it. Lets the readout
  //                             stay on the released value until the seek lands
  //                             (no flicker back to the stale position), then
  //                             hand back to the video-driven value.
  // ---------------------------------------------------------------------------
  const onScrubPreviewRef = useRef(onScrubPreview);
  const pendingPreviewClearRef = useRef(false);
  useEffect(() => {
    onScrubPreviewRef.current = onScrubPreview;
  }, [onScrubPreview]);

  // ---------------------------------------------------------------------------
  // Scrubbing-signal refs (onScrubbingChange — suppress the center ▶).
  //   onScrubbingChangeRef      — latest callback, so the [videoRef]-scoped play
  //                               handler clears the held signal without
  //                               re-subscribing or capturing a stale closure.
  //   scrubbingEmittedRef       — true once this gesture emitted scrubbing=true
  //                               (a pointer drag). Gates the matching false so a
  //                               keyboard seek (which never emits true) can't
  //                               emit a stray false.
  //   pendingScrubbingClearRef  — set on a was-playing release/cancel; the first
  //                               play/playing event clears the held signal.
  //                               Holding it true through the resume bridges the
  //                               window where isPlaying is still false so the
  //                               center ▶ never flashes for a frame.
  // ---------------------------------------------------------------------------
  const onScrubbingChangeRef = useRef(onScrubbingChange);
  const scrubbingEmittedRef = useRef(false);
  const pendingScrubbingClearRef = useRef(false);
  useEffect(() => {
    onScrubbingChangeRef.current = onScrubbingChange;
  }, [onScrubbingChange]);

  // Latest onPreviewActiveChange callback, so the preview-visibility effect
  // below can emit without re-subscribing on every parent re-render.
  const onPreviewActiveChangeRef = useRef(onPreviewActiveChange);
  useEffect(() => {
    onPreviewActiveChangeRef.current = onPreviewActiveChange;
  }, [onPreviewActiveChange]);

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
  // Post-commit hover suppression (preview-card freeze fix).
  //   suppressHoverRef  — true between a commit/cancel and the next genuine
  //                       pointer move (or a track leave). Releasing
  //                       setPointerCapture on pointerUp dispatches a SYNTHETIC
  //                       pointermove at the release coordinates; by then the
  //                       drag is over (pointerDragRef false) so it would land in
  //                       the hover branch and re-pin the card at the release
  //                       spot ("frozen card"). This flag swallows that one
  //                       no-move event.
  //   commitClientXRef  — clientX captured at commit/cancel. The synthetic move
  //                       carries the identical coordinate, so a move whose
  //                       clientX differs is a real move and lifts suppression.
  // ---------------------------------------------------------------------------
  const suppressHoverRef = useRef(false);
  const commitClientXRef = useRef(0);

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

    // First video event after a committed seek clears the sticky drag preview
    // (handed back to the video-driven readout). Shared by timeupdate + seeked
    // so whichever fires first wins. No-op unless a commit set the pending flag.
    function clearStickyPreview() {
      if (!pendingPreviewClearRef.current) return;
      pendingPreviewClearRef.current = false;
      onScrubPreviewRef.current?.(null);
    }

    // First resume event after a was-playing release/cancel clears the held
    // scrubbing signal (center-▶ suppression). Clearing here — rather than on
    // release — bridges the gap until the video actually resumes: at this point
    // the parent's own play/playing handler has set isPlaying=true in the SAME
    // event dispatch, so React batches both updates and the button never flashes.
    // No-op unless a was-playing release/cancel set the pending flag.
    function clearScrubbingSuppression() {
      if (!pendingScrubbingClearRef.current) return;
      pendingScrubbingClearRef.current = false;
      scrubbingEmittedRef.current = false;
      onScrubbingChangeRef.current?.(false);
    }

    function onTimeUpdate() {
      if (!video) return;
      clearStickyPreview();
      setCurrentTime(video.currentTime);
    }

    // Resume signals — clear the held center-▶ suppression (see above). Both are
    // wired because `play` fires the instant play() is invoked while `playing`
    // fires once playback genuinely (re)starts after buffering; whichever lands
    // first clears, the pending guard makes the other a no-op.
    function onResume() {
      clearScrubbingSuppression();
    }

    // Immediate time-on-seek (Feature 1): `seeking` carries the clamped target
    // the instant a seek is assigned, before the segment loads — the browser
    // defers `timeupdate` on a seek into unbuffered video until it resolves. The
    // fill is driven by dragValue while dragging (displayTime), so this update
    // is correctly masked mid-drag and only moves the bar for non-drag seeks.
    function onSeeking() {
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
      clearStickyPreview();
      setCurrentTime(video.currentTime);
      setBufferedEnd(readBuffered());
    }

    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("seeking", onSeeking);
    video.addEventListener("progress", onProgress);
    video.addEventListener("loadedmetadata", onMetadata);
    video.addEventListener("durationchange", onDurationChange);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("play", onResume);
    video.addEventListener("playing", onResume);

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
      video.removeEventListener("seeking", onSeeking);
      video.removeEventListener("progress", onProgress);
      video.removeEventListener("loadedmetadata", onMetadata);
      video.removeEventListener("durationchange", onDurationChange);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("play", onResume);
      video.removeEventListener("playing", onResume);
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

  // Define a `value` property on the slider div once on mount. This satisfies
  // testing-library's fireEvent.change({ target: { value } }) path
  // (setNativeValue looks for own-property or prototype `value` setter and
  // throws if absent). The setter is a no-op — the div has no onChange handler
  // and keyboard seeking is handled globally (C4). The getter returns the
  // current displayTime ref so aria-valuenow and the value property agree.
  const displayTimeRef = useRef(0);
  useEffect(() => {
    const el = sliderRef.current;
    if (!el || "value" in el) return;
    Object.defineProperty(el, "value", {
      configurable: true,
      enumerable: false,
      get: () => String(displayTimeRef.current),
      set: () => { /* no-op: keyboard seek is global-only (C4) */ },
    });
  }, []); // once on mount

  // ---------------------------------------------------------------------------
  // C3 — clientX → seconds mapping using the slider element's own rect.
  // Full edge-to-edge linear mapping: left edge = 0, right edge = duration.
  // The same rect is used for both drag and hover so all visual layers share
  // one coordinate space (no half-thumb-width offset as with native inputs).
  // ---------------------------------------------------------------------------

  function valueFromClientX(clientX: number, el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return pct * duration;
  }

  // ---------------------------------------------------------------------------
  // D2 — Release handlers: commit the drag value as a single real seek.
  // ---------------------------------------------------------------------------

  // Feature 2 — capture wasPlaying and pause at the start of a pointer drag.
  // Called from handlePointerDown on the first tick of a gesture; gated on
  // pointerDragRef so only pointer drags ever pause. Reads video.paused live.
  function beginScrub() {
    if (scrubbingRef.current) return; // already started this gesture
    scrubbingRef.current = true;
    if (!pointerDragRef.current) return; // not a pointer drag
    // Suppress the center ▶ for the whole gesture, whether the video was playing
    // OR already paused when grabbed — an active drag is a non-steady-state
    // moment; knob + preview are the focus.
    scrubbingEmittedRef.current = true;
    onScrubbingChange?.(true);
    const video = videoRef.current;
    wasPlayingRef.current = video ? !video.paused : false;
    if (wasPlayingRef.current) onScrubPause?.();
  }

  // Feature 2 — resume after the gesture ends (release OR cancel). Resumes only
  // if beginScrub paused for this gesture. Always clears the gesture refs so a
  // stray click (pointerdown with no value change) cannot leave pointerDragRef
  // stuck true.
  function endScrub() {
    pointerDragRef.current = false;
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    const resumed = wasPlayingRef.current;
    if (resumed) onScrubResume?.();
    wasPlayingRef.current = false;
    // Center-▶ suppression: only relevant if this gesture emitted true (a pointer
    // drag — keyboard never does). Was-paused → clear now (no resume to wait on).
    // Was-playing → HOLD true and clear on the resume (play/playing) so the button
    // never flashes between release and the actual resume.
    if (!scrubbingEmittedRef.current) return;
    if (resumed) {
      pendingScrubbingClearRef.current = true;
    } else {
      scrubbingEmittedRef.current = false;
      onScrubbingChange?.(false);
    }
  }

  function commitSeek() {
    if (isDraggingRef.current) {
      const val = dragValueRef.current;
      onSeek(val);
      // Optimistic update: hold the fill at the released position immediately so
      // there is no one-frame snap-back to the stale React currentTime state while
      // waiting for the next timeupdate (or the authoritative `seeked` event).
      setCurrentTime(val);
      isDraggingRef.current = false;
      setIsDragging(false);
      // Readout preview: keep it STICKY at the released value (already emitted by
      // the last pointermove) and mark it pending — the first timeupdate/seeked
      // after the seek lands clears it. Bridges the gap so the bar readout never
      // flickers back to the stale position before the seek resolves.
      pendingPreviewClearRef.current = true;
    }
    // Always end the scrub gesture (resume-if-was-playing + clear refs), even on
    // a release with no value change — otherwise pointerDragRef would stay true.
    endScrub();
  }

  // Abandon an interrupted drag (pointer/touch cancel). Without this, isDragging
  // stays true and the scrubber freezes at dragValue while never committing a seek.
  // Cancelling resets to live currentTime rather than seeking to an unintended spot,
  // and resumes playback if the gesture had paused it (without seeking).
  function cancelDrag() {
    isDraggingRef.current = false;
    setIsDragging(false);
    endScrub();
    // Readout preview: clear immediately (the seek was abandoned, so there is no
    // landed position to bridge to). Drop any pending sticky-clear so a later
    // unrelated timeupdate doesn't re-emit a stray null.
    pendingPreviewClearRef.current = false;
    onScrubPreview?.(null);
    // Self-sufficient teardown: also clear any desktop hover state and a queued
    // hover rAF. During a normal drag hoverState is already null (handlePointerDown
    // cleared it), so this is defensive there — but it is load-bearing for the
    // lostpointercapture path (Bug 1): a drag that escapes the window ends with no
    // pointerleave ever firing, so cancelDrag is the only thing that can take the
    // preview card down. Mirrors handlePointerLeave's clearing.
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    pendingHoverRef.current = null;
    setHoverState(null);
  }

  // ---------------------------------------------------------------------------
  // C3 — Pointer event handlers for the custom role="slider" div.
  //
  // pointerdown anywhere on the slider jumps to the pressed position and begins
  // a drag (jump-then-drag). pointermove in drag mode updates the drag value;
  // in hover mode (no drag) it feeds the rAF-throttled hover thumbnail path.
  // pointerup commits the single seek. pointercancel abandons without seeking.
  // ---------------------------------------------------------------------------

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    // Capture so subsequent pointermove/pointerup follow this pointer even if
    // it moves off the element. The ?. guard is required: jsdom has no
    // setPointerCapture, so tests assert it's called when present and that its
    // absence doesn't throw.
    e.currentTarget.setPointerCapture?.(e.pointerId);
    // Clear any pre-drag desktop hover state (and a possibly-queued hover rAF)
    // before the drag begins. While dragging, isDragging masks hoverState, but
    // on release isDragging flips false and a stale pre-drag hoverState would
    // paint the preview card at the old hover position for a frame until the
    // next pointermove. Mirror handlePointerLeave's clearing to close both the
    // leftover-state and in-flight-rAF paths. Inert on touch (hover never runs).
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    pendingHoverRef.current = null;
    setHoverState(null);
    // New gesture — drop any leftover post-commit hover suppression (harmless,
    // since a fresh drag masks hover anyway, but keeps the flag honest).
    suppressHoverRef.current = false;
    // Mark as pointer drag BEFORE beginScrub — beginScrub reads this flag to
    // decide whether to pause.
    pointerDragRef.current = true;
    beginScrub();
    const next = valueFromClientX(e.clientX, e.currentTarget);
    isDraggingRef.current = true;
    dragValueRef.current = next;
    setDragValue(next);
    setIsDragging(true);
    onScrubPreview?.(next);
  }

  // Merged drag + hover handler. When a drag is active (pointerDragRef true),
  // updates the drag position. Otherwise falls through to the rAF-throttled
  // hover-thumbnail path (desktop seek preview).
  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    if (pointerDragRef.current) {
      // Active drag — update drag position and preview.
      const next = valueFromClientX(e.clientX, e.currentTarget);
      isDraggingRef.current = true;
      dragValueRef.current = next;
      setDragValue(next);
      setIsDragging(true);
      onScrubPreview?.(next);
      return;
    }
    // Post-commit suppression: swallow the synthetic release-move (identical
    // clientX to the commit point) so the card stays gone; lift suppression the
    // instant the pointer moves to a genuinely new position and fall through.
    if (suppressHoverRef.current) {
      if (e.clientX === commitClientXRef.current) return;
      suppressHoverRef.current = false;
    }
    // No drag active — desktop hover thumbnail rAF path (cancel-and-reschedule
    // throttle: each move cancels the previous rAF and schedules a fresh one).
    // Guard: skip when duration is zero (metadata not yet loaded) or disabled.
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

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    if (!pointerDragRef.current) return;
    commitSeek();
    // Arm hover suppression for the synthetic release-move (see suppressHoverRef)
    // so the preview card does not re-pin itself at the release spot.
    suppressHoverRef.current = true;
    commitClientXRef.current = e.clientX;
  }

  function handlePointerCancel(e: React.PointerEvent<HTMLDivElement>) {
    cancelDrag();
    // Same synthetic-release-move suppression as a normal commit.
    suppressHoverRef.current = true;
    commitClientXRef.current = e.clientX;
  }

  // Bug 1 — drag escapes the window (no pointerup ever arrives here).
  //
  // handlePointerDown calls setPointerCapture; if the window blurs or the user
  // releases over another window, the pointerup is delivered to that other window
  // and handlePointerUp/commitSeek never runs. Without this, isDragging stays
  // stuck true and the preview card freezes (the seek correctly never commits,
  // which is the "clicking outside cancels the drag" behaviour the user already
  // sees — only the visual teardown was missing).
  //
  // The browser fires `lostpointercapture` on this element whenever capture ends,
  // including that abnormal loss, so we treat a still-active drag as a cancel
  // (no seek committed). Guard on pointerDragRef: a normal pointerup ALSO releases
  // capture and fires this event, but commitSeek has already flipped pointerDragRef
  // false by then, so this no-ops and never clobbers the commit's
  // sticky-preview-until-seek-lands logic.
  function handleLostPointerCapture() {
    if (!pointerDragRef.current) return;
    cancelDrag();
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
    // Leaving the track is itself a fresh interaction boundary — lift any
    // post-commit suppression so re-entering (even at the release spot) re-shows.
    suppressHoverRef.current = false;
  }

  // ---------------------------------------------------------------------------
  // Derived percentages for the visual layers.
  // While dragging, drive layers from dragValue so the knob/fill follow the
  // thumb and do not snap back to live currentTime on the next 4 Hz tick.
  // Guard against division by zero when duration is 0.
  // ---------------------------------------------------------------------------

  const displayTime = isDragging ? dragValue : currentTime;
  // Keep the `.value` getter (defined once above) in sync with the latest
  // displayTime. This ref is only ever read later, asynchronously, by
  // external code probing the DOM node's `.value` (e.g. testing-library's
  // fireEvent path) — never synchronously during this render — so writing it
  // in a layout effect (synchronously after commit, before paint) instead of
  // during render satisfies react-hooks/refs with no behavior change.
  useLayoutEffect(() => {
    displayTimeRef.current = displayTime;
  });
  const playedPct = duration > 0 ? (displayTime / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (bufferedEnd / duration) * 100 : 0;

  // Chapter segmentation (Subtask B): render interior gap dividers when ≥ 2
  // chapters are provided and duration is known (Q8 fallback: continuous rail
  // until loadedmetadata sets duration > 0). Interaction layer is untouched —
  // dividers are pointer-events-none decoration under the full-width slider.
  const segmented = chapters.length >= 2 && duration > 0;

  // True-gap separators: rather than painting a line over the rail, mask the
  // rail group (track bg + buffered + played share one box) so a transparent
  // sliver is cut at each interior boundary and the darker scrim shows through —
  // the YouTube look. The mask is fed through a CSS custom property so its value
  // is reliably introspectable in tests (jsdom drops the mask longhands but
  // always preserves custom props).
  const railMaskStyle: React.CSSProperties | undefined = segmented
    ? ({
        "--chapter-gap-mask": buildChapterGapMask(chapters, duration),
        WebkitMaskImage: "var(--chapter-gap-mask)",
        maskImage: "var(--chapter-gap-mask)",
      } as React.CSSProperties)
    : undefined;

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

  // Lift preview-card visibility to the parent (drag OR hover). Keyed on the
  // bare boolean so it fires only on show/hide transitions, not on every
  // pointermove that shifts the card's position.
  const previewActive = activePreview !== null;
  useEffect(() => {
    onPreviewActiveChangeRef.current?.(previewActive);
  }, [previewActive]);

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
  // D5 — also skip speculative prefetch on a constrained connection (Save-Data
  // or 2g/slow-2g). Read navigator.connection defensively at the call site; the
  // pure shouldPrefetchThumbnails util makes the decision. The on-demand hover
  // image (useHeldThumbnail's decode of `requestedFrame`) is never gated — the
  // user explicitly wants that frame.
  const prefetchUrls =
    activePreviewTime !== undefined &&
    prefetchUrlsFor &&
    shouldPrefetchThumbnails(readConnection())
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
    // C3 — Hand-rolled role="slider" div replaces the native <input type="range">.
    // Unified Pointer Events drive all seek interactions. touch-none prevents
    // browser scroll hijacking during a vertical-drift drag on mobile. select-none
    // prevents text selection highlight on rapid drag. The hit area grows to h-5
    // (20px) on ANY touch device (isTouch — phone AND iPad/wide-touch) so a thumb
    // can grab the otherwise-tiny track; the visual layers inside are unchanged.
    // Deliberately not behind the @max-[480px]/player phone query: hit-testing
    // with a finger is hard at any player width, not just phone-width.
    //
    // A precise desktop pointer gets h-3 (12px) instead of the bare 4px track —
    // a forgiving band so the mouse needn't pixel-hunt the bar. -my-1 (−8px)
    // overflows that extra height symmetrically above/below the items-center
    // track, so the visible bar position and the control-bar height are
    // pixel-identical to a bare 4px slider (no layout shift). Side effect by
    // design: the wider zone is also the hover root, so the thumbnail preview and
    // the group-hover/scrub bar+knob thickening wake within ~4px of the bar
    // (the YouTube/Vimeo "approach to wake" feel).
    <div
      ref={sliderRef}
      role="slider"
      aria-label={WATCH_COPY.scrubber.seekAriaLabel}
      aria-valuemin={0}
      aria-valuemax={duration || 0}
      aria-valuenow={displayTime}
      aria-valuetext={`${formatTime(displayTime)} ${WATCH_COPY.scrubber.ofSeparator} ${formatTime(duration)}`}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
      onLostPointerCapture={handleLostPointerCapture}
      className={`group/scrub relative flex w-full cursor-pointer touch-none select-none items-center ${
        isTouch ? "h-5" : "h-3 -my-1"
      }`}
    >
      {/* ---- Seek bar track + layers (broadcast: brand-red fill + knob) ----
          The track is a thin 4px bar that grows to 6px on hover, mirroring the
          familiar broadcast/YouTube scrubber feel from the approved chrome.

          NOTE: the "currentTime / duration" readout used to live here, but the
          approved chrome puts it inline in the button row. It now lives in the
          isolated <TimeReadout> leaf (see time-readout.tsx) so the 4 Hz
          re-renders stay scoped without the readout sitting under the track.

          The hover preview card is cleared by onPointerLeave on the OUTER slider
          div (above) — the same element that owns onPointerMove (which sets the
          hover state). Keeping enter and leave on one element is what fixes Bug 2:
          the slider hit area grows to 20px on touch-capable devices, so a leave
          handler on the inner 4px rail would miss the pointer exiting through the
          gap above the rail and the card would stick. */}
      <div
        className={`relative h-1 w-full transition-[height] duration-150 group-hover/scrub:h-1.5 ${
          // Phone player has no hover state, so render the track at the hover
          // size (6px) by default. Same isTouch + container-query gate as the
          // hit area on the slider div, so visible size and touch target align.
          isTouch ? " @max-[480px]/player:h-1.5" : ""
        }`}
      >
        {/* ---- Masked rail group (track bg + buffered + played) ----
            These three layers share ONE box so a single CSS mask cuts
            transparent gaps through all of them at the chapter boundaries (see
            railMaskStyle / buildChapterGapMask). Without chapters the mask is
            undefined and the rail is the plain continuous track. (The hover-clear
            onPointerLeave lives on the outer slider div, not here — see Bug 2 note
            above.) */}
        <div
          data-testid="chapter-gap-rail"
          className="absolute inset-0 rounded-full bg-white/[0.28]"
          style={railMaskStyle}
        >
          {/* Buffered layer (behind played) */}
          <div
            data-testid="buffered-bar"
            className="absolute inset-y-0 left-0 rounded-full bg-white/40"
            style={{ width: `${bufferedPct}%` }}
          />

          {/* Played progress layer — --player-accent (dark-safe ember) */}
          <div
            data-testid="played-bar"
            className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-player-accent"
            style={{ width: `${playedPct}%` }}
          />
        </div>

        {/* ---- Chapter boundary markers (position anchors, Subtask B) ----
            The visible separator is now the transparent gap cut by the rail mask
            above; these zero-paint markers stay in the DOM as pointer-events-none
            position anchors at each interior boundary (chapters[1..n-1].start) so
            boundary-position tests — and any future per-boundary affordance —
            keep a stable handle. */}
        {segmented &&
          chapters.slice(1).map((ch) => (
            <div
              key={ch.start}
              data-testid="chapter-segment-gap"
              className="pointer-events-none absolute inset-y-0 w-[2px] -translate-x-1/2"
              style={{ left: `${(ch.start / duration) * 100}%` }}
            />
          ))
        }

        {/* Playhead knob — --player-accent, 13px round, sits at the played edge.
            Grows to 17px on scrubber hover (mirrors the track's hover growth)
            so the grab target reads bigger when the user reaches for it. On a
            phone player (no hover) it renders at that 17px size by default —
            same isTouch + container-query gate as the track and hit area. */}
        <div
          data-testid="scrub-knob"
          className={`pointer-events-none absolute top-1/2 h-[13px] w-[13px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-player-accent transition-[height,width] duration-150 group-hover/scrub:h-[17px] group-hover/scrub:w-[17px] ${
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
            className="pointer-events-none absolute max-w-40 -translate-x-1/2 overflow-hidden rounded-md bg-black/80 shadow-lg ring-1 ring-white/10"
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

            {/* Caption. When ≥ 2 chapters are provided the timestamp and the
                active chapter title share ONE line: time is the fixed left
                anchor (never clipped) and the title follows, ellipsis-truncating
                within the card width. The active chapter is resolved from the
                preview time via chapterIndexAt. Without chapters it's the bare
                centered timestamp, so the no-chapters card layout is unchanged.
                Both data-testids are preserved (scrub-bubble for SC8/SC9, plus
                the thumbnail-only paths; scrub-chapter-title for SC20). */}
            {chapters.length >= 2 ? (
              <div className="flex items-center justify-center gap-1 px-1.5 py-0.5 text-xs text-white">
                <span data-testid="scrub-bubble" className="shrink-0">
                  {formatTime(activePreview.time)}
                </span>
                <span aria-hidden className="shrink-0 text-white/50">
                  ·
                </span>
                <span
                  data-testid="scrub-chapter-title"
                  className="min-w-0 truncate font-medium"
                >
                  {chapters[chapterIndexAt(chapters, activePreview.time)]?.title}
                </span>
              </div>
            ) : (
              <div
                data-testid="scrub-bubble"
                className="px-1.5 py-0.5 text-center text-xs text-white"
              >
                {formatTime(activePreview.time)}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
