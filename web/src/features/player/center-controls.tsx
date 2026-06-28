"use client";

// Lane D — CenterControls: the in-frame click/tap interaction layer.
//
// A single transparent surface (z-15, between the watermark at z-10 and the
// control bar at z-20) that owns everything that happens when the user clicks
// or taps the *body* of the video — distinct from the bottom control bar.
//
// Responsibilities:
//   • Desktop: click-to-toggle play/pause (the primary desktop gesture).
//   • A persistent big play button in the centre while paused (steady-state),
//     plus — on touch only — a centre pause button while playing that rides
//     with the control bar (shown only when the bar is visible).
//   • Desktop: double-click toggles fullscreen. The first click has ALREADY
//     toggled play/pause (optimistic — see below), so a double-click undoes
//     that toggle and goes fullscreen, leaving play state unchanged.
//   • Touch: a single body tap toggles the control chrome (bar) — show if
//     hidden, hide if visible — and NEVER toggles play/pause. Play/pause on
//     touch happens only via the centre ▶ / ⏸ button. Double-tap on the
//     left/right edges still seeks ∓ the configured skip interval.
//
// This is a pure gesture layer: the seek confirmation flash lives in
// <SeekFlash> (seek-flash.tsx), driven by CoursePlayer's single seek choke
// point so EVERY seek source flashes, not just the touch double-tap here.
//
// Why a dedicated layer rather than onClick on <video>: the persistent button
// has to render in the overlay stack anyway, and routing a click on the button
// back through a <video> handler would double-toggle. One surface owns the
// whole "click region" so the behaviour lives in one place.
//
// Gate: the layer is INERT unless `active` (canPlay && no terminal overlay).
// While inert it renders nothing and ignores pointer input — the centred
// spinner / terminal overlay (z-30 in CoursePlayer) own those moments.
//
// Disambiguation: single vs double click. The two pointer types resolve it
// differently:
//   • Desktop (mouse/pen) — OPTIMISTIC: toggle play/pause immediately on the
//     first click (zero latency). If a second click lands within
//     DOUBLE_CLICK_MS it was a double-click → undo the toggle and go
//     fullscreen. A real double-click briefly blips the play state, which is
//     imperceptible and the price of an instant single-click response.
//   • Touch — OPTIMISTIC (every zone): a tap resolves the chrome toggle
//     immediately (zero latency, centre AND edges). An edge tap also arms a
//     DOUBLE_CLICK_MS window: if a second edge tap lands, it's a ±5s seek. The
//     first tap's optimistic chrome toggle is reconciled by the parent's
//     reveal-on-pointerdown on that second tap (a brief bar flicker when the
//     bar was visible — the same imperceptible tradeoff as the desktop
//     optimistic play toggle), so we never delay the single-tap chrome toggle.

import { useCallback, useEffect, useRef } from "react";

// ---------------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------------

/** Window to wait for a second click before committing a single-click. */
const DOUBLE_CLICK_MS = 250;
/**
 * Touch tap zones across the frame width: left 40% / centre 20% / right 40%.
 * Edge zones drive double-tap seek; the centre is the toggle target.
 */
const EDGE_ZONE_FRACTION = 0.4;

type Zone = "left" | "center" | "right";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface CenterControlsProps {
  /** True only when canPlay AND no terminal overlay is showing. Layer is inert otherwise. */
  active: boolean;
  /** Mirrored play state — drives the persistent centre ▶ / ⏸ button. */
  isPlaying: boolean;
  /**
   * True while the user is actively dragging the scrubber. Pause-on-scrub flips
   * isPlaying to false mid-drag, which would otherwise pop the centre ▶ up over
   * the thumbnail preview. Suppresses the centre play button for the whole
   * gesture (whether the video was playing or already paused when grabbed); the
   * Scrubber holds it true through the resume so the button never flashes on
   * release. See course-player.tsx's `scrubbing` state.
   */
  scrubbing: boolean;
  /**
   * Coarse-pointer (touch) device. Selects the touch gesture model: body taps
   * toggle the chrome and the centre ⏸ button appears while playing. On
   * non-touch this is false and the playing-state centre button is suppressed.
   */
  isTouch: boolean;
  /**
   * Reactive control-bar visibility. Drives the touch ⏸ button (it rides with
   * the bar) and is snapshotted at pointerdown for the touch tap-toggle (the
   * snapshot is the PRE-reveal value, since the container's reveal lands in a
   * later render).
   */
  controlsVisible: boolean;
  /** Toggle playback (gate-aware in the parent). */
  onTogglePlay(): void;
  /** Show/hide the control chrome (touch body tap). */
  onToggleControls(): void;
  /** Relative seek in seconds (touch edge double-tap). */
  onSeekBy(seconds: number): void;
  /** Magnitude of an edge double-tap seek (the configured skip interval). */
  skipSeconds: number;
  /** Toggle fullscreen (desktop double-click). */
  onFullscreen(): void;
}

// ---------------------------------------------------------------------------
// Icon (centred play glyph — larger than the control-bar set)
// ---------------------------------------------------------------------------

function BigPlayIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-8 translate-x-[1px]" aria-hidden>
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function BigPauseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-8" aria-hidden>
      <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function CenterControls({
  active,
  isPlaying,
  isTouch,
  scrubbing,
  controlsVisible,
  onTogglePlay,
  onToggleControls,
  onSeekBy,
  skipSeconds,
  onFullscreen,
}: CenterControlsProps): React.JSX.Element | null {
  // --- Mutable interaction state (refs so the deferred click handler reads
  //     live values without re-arming listeners). ---
  const clickCountRef = useRef(0);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerTypeRef = useRef<string>("mouse");
  const zoneRef = useRef<Zone>("center");
  const wasControlsVisibleRef = useRef(false);
  // Live mirror for the deferred (setTimeout) click handlers — kept current via
  // an effect (the codebase's canPlayRef pattern) so we never read a ref during
  // render. Lets a deferred resolve bail if the gate closed during the
  // disambiguation window.
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  });

  // --- Pointer / click handling -------------------------------------------

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      pointerTypeRef.current = e.pointerType || "mouse";
      const rect = e.currentTarget.getBoundingClientRect();
      const frac = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
      zoneRef.current =
        frac < EDGE_ZONE_FRACTION
          ? "left"
          : frac > 1 - EDGE_ZONE_FRACTION
            ? "right"
            : "center";
      // Snapshot control-bar visibility BEFORE the parent's pointerdown handler
      // reveals it. This child handler bubbles first AND the parent's reveal
      // lands in a later render, so the reactive `controlsVisible` prop still
      // holds the PRE-reveal value at this instant.
      wasControlsVisibleRef.current = controlsVisible;
    },
    [controlsVisible],
  );

  // Touch-only resolvers (desktop resolves inline in handleClick, optimistically).
  const resolveSingle = useCallback(() => {
    if (!activeRef.current) return; // gate closed during the disambiguation wait
    // Touch single-tap toggles the control chrome — it NEVER toggles play/pause
    // (that lives on the centre ▶ / ⏸ button). The parent's pointer-activity
    // handler already revealed the bar on pointerdown, so:
    //   • bar was HIDDEN → that reveal IS the gesture; nothing to do here (the
    //     2.5 s auto-hide is already armed by the reveal).
    //   • bar was VISIBLE → the user wants it gone; hide it now. Owning the hide
    //     here (rather than reveal-then-timer) avoids a reveal-then-hide flicker.
    if (wasControlsVisibleRef.current) {
      onToggleControls();
    }
  }, [onToggleControls]);

  const resolveDouble = useCallback(() => {
    if (!activeRef.current) return; // gate closed during the disambiguation wait
    // Edge double-tap → seek; centre double-tap → nothing. The seek flash is
    // owned by <SeekFlash> upstream — onSeekBy routes through CoursePlayer's
    // seek choke point, which pulses it.
    if (zoneRef.current === "left") {
      onSeekBy(-skipSeconds);
    } else if (zoneRef.current === "right") {
      onSeekBy(skipSeconds);
    }
  }, [onSeekBy, skipSeconds]);

  const handleClick = useCallback(() => {
    if (!active) return;

    // Touch: resolve the chrome toggle OPTIMISTICALLY everywhere — centre AND
    // edges — so a body tap is never delayed. A CENTRE tap has no double-tap
    // gesture, so it resolves and is done. An EDGE tap also arms a window: a
    // second edge tap within it is a ±5s seek. The first edge tap's optimistic
    // toggle is reconciled by the parent's reveal-on-pointerdown on that second
    // tap (mirrors the desktop optimistic play toggle below).
    if (pointerTypeRef.current === "touch") {
      if (zoneRef.current === "center") {
        // Drop any pending edge window so it can't fire a stray seek later.
        if (clickTimerRef.current !== null) {
          clearTimeout(clickTimerRef.current);
          clickTimerRef.current = null;
        }
        clickCountRef.current = 0;
        resolveSingle();
        return;
      }
      // Edge: toggle now (instant), but watch for a second tap → seek.
      clickCountRef.current += 1;
      if (clickCountRef.current === 1) {
        resolveSingle(); // act now — don't wait on the disambiguation window
        clickTimerRef.current = setTimeout(() => {
          clickCountRef.current = 0;
          clickTimerRef.current = null;
        }, DOUBLE_CLICK_MS);
      } else {
        // Second tap within the window → edge double-tap seek.
        if (clickTimerRef.current !== null) {
          clearTimeout(clickTimerRef.current);
          clickTimerRef.current = null;
        }
        clickCountRef.current = 0;
        resolveDouble();
      }
      return;
    }

    // Desktop (mouse/pen): optimistic toggle for zero latency.
    clickCountRef.current += 1;
    if (clickCountRef.current === 1) {
      onTogglePlay(); // act now — don't wait on the disambiguation window
      // Arm a window only to recognise a follow-up click as a double-click.
      clickTimerRef.current = setTimeout(() => {
        clickCountRef.current = 0;
        clickTimerRef.current = null;
      }, DOUBLE_CLICK_MS);
    } else {
      // Second click within the window → double-click. Undo the optimistic
      // first-click toggle (so play state is net-unchanged) and go fullscreen.
      if (clickTimerRef.current !== null) {
        clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      clickCountRef.current = 0;
      onTogglePlay();
      onFullscreen();
    }
  }, [active, resolveSingle, resolveDouble, onTogglePlay, onFullscreen]);

  // Explicit centre button: a real control, no disambiguation. stopPropagation
  // keeps the surrounding layer's click handler from also firing.
  const handleButtonClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onTogglePlay();
    },
    [onTogglePlay],
  );

  // Clear the pending click timer on unmount. While mounted-but-inert (gate
  // closed) the component returns null and the resolve* guards bail on
  // activeRef — so no inert-transition effect is needed.
  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) clearTimeout(clickTimerRef.current);
    };
  }, []);

  // Inert: render nothing, claim no pointer events.
  if (!active) return null;

  // Centre button:
  //   • Paused (any device) → ▶, always visible (steady-state affordance).
  //   • Playing + touch → ⏸, but only while the control bar is visible (it
  //     rides with the chrome — touch has no other in-frame pause affordance).
  //   • Playing + desktop → nothing (desktop pauses by clicking the body).
  //   • Scrubbing (any device) → nothing: an active drag is a non-steady-state
  //     moment and the button would pop over the thumbnail preview (pause-on-scrub
  //     flips isPlaying to false). Held through the resume to avoid a release-flash.
  const showPlayButton = !isPlaying && !scrubbing;
  const showPauseButton = isTouch && isPlaying && controlsVisible;
  const showPersistentButton = showPlayButton || showPauseButton;

  return (
    // The layer is a pointer target; keyboard play/pause is handled by the
    // container's key handler and by the focusable centre button below.
    <div
      data-testid="center-controls"
      className="absolute inset-0 z-[15]"
      onPointerDown={handlePointerDown}
      onClick={handleClick}
    >
      {/* ---- Persistent centre button: ▶ while paused, ⏸ while playing (touch) ---- */}
      {showPersistentButton && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <button
            type="button"
            aria-label={showPlayButton ? "Play" : "Pause"}
            onClick={handleButtonClick}
            // Stop key events bubbling to the container handler so Space/Enter
            // activate the button once instead of toggling twice.
            onKeyDown={(e) => e.stopPropagation()}
            className="pointer-events-auto flex size-16 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/70"
          >
            {showPlayButton ? <BigPlayIcon /> : <BigPauseIcon />}
          </button>
        </div>
      )}
    </div>
  );
}
