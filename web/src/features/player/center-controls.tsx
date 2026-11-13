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
//   • Touch — CENTRE zone: a body tap toggles the control chrome (bar) —
//     show if hidden (handled by the parent's reveal-on-pointerdown), hide if
//     visible (handled here via onToggleControls on pointerup). Never toggles
//     play/pause on touch. Play/pause on touch happens only via the centre
//     ▶ / ⏸ button.
//   • Touch — EDGE zone: YouTube-style activate-then-repeat + accumulate seek
//     gesture. Phase machine (idle → pending → armed):
//       tap-1  (idle→pending):  optimistic chrome toggle via onSetControlsVisible.
//       tap-2  (pending→armed): PROMOTE — revert chrome, seek ±skip.
//       tap-3+ (armed):         seek again immediately; displayTotal climbs.
//     The gesture fires on pointerup (not click) so the parent can suppress its
//     own reveal-on-pointerdown for the duration of the burst.
//
// This is a pure gesture layer: the seek confirmation flash lives in
// <SeekFlash> (seek-flash.tsx), driven by CoursePlayer's single seek choke
// point so EVERY seek source flashes, not just the touch gesture here.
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
// Disambiguation — single vs double click/tap. The two pointer types resolve
// it differently:
//   • Desktop (mouse/pen) — OPTIMISTIC: toggle play/pause immediately on the
//     first click (zero latency). If a second click lands within
//     DOUBLE_CLICK_MS it was a double-click → undo the toggle and go
//     fullscreen. A real double-click briefly blips the play state, which is
//     imperceptible and the price of an instant single-click response.
//   • Touch — ALL gesture resolution moves to pointerup. The onClick handler
//     is a deliberate no-op for touch (the browser fires a synthetic click
//     after pointerup; we bail immediately). This lets onRevealSuppressChange
//     gate the parent's reveal-on-pointerdown reliably without the click-based
//     path interfering.

import { useCallback, useEffect, useRef } from "react";
import { WATCH_COPY } from "./watch-copy";

// ---------------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------------

/** Window to wait for a second click before committing a single-click (desktop),
 *  and the activation window within which a second edge tap must land to promote
 *  a tap-1 into an armed seek gesture (touch). */
const DOUBLE_CLICK_MS = 250;
/**
 * Relaxed repeat window once the edge gesture is armed. A subsequent edge tap
 * within this window accumulates seek magnitude without needing a fresh
 * double-tap activation sequence.
 */
const SEEK_SUSTAIN_MS = 600;
/**
 * Maximum pixel distance between pointerdown and pointerup before the contact
 * is classified as a swipe (ignored) rather than a tap. Applies to both X and
 * Y axes independently.
 */
const TAP_MOVE_TOLERANCE_PX = 10;
/**
 * Touch tap zones across the frame width: left 40% / centre 20% / right 40%.
 * Edge zones drive the edge-seek gesture; the centre is the chrome-toggle
 * target.
 */
const EDGE_ZONE_FRACTION = 0.4;

type Zone = "left" | "center" | "right";
/** Touch edge-gesture phase machine state. */
type Phase = "idle" | "pending" | "armed";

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
  /** Show/hide the control chrome (touch CENTRE-zone tap). */
  onToggleControls(): void;
  /**
   * Relative seek in seconds. `displayTotal` (optional) is the accumulated
   * burst magnitude to show in the flash overlay; omitted by every non-touch-
   * burst seek source (keyboard, ControlBar).
   */
  onSeekBy(seconds: number, displayTotal?: number): void;
  /** Magnitude of each edge-seek step (the configured skip interval). */
  skipSeconds: number;
  /** Toggle fullscreen (desktop double-click). */
  onFullscreen(): void;
  /**
   * Explicit chrome setter (NOT a toggle). Lets the edge gesture deterministically
   * revert tap-1's optimistic chrome change when it promotes to a seek on tap-2,
   * and fires the optimistic toggle itself on tap-1.
   */
  onSetControlsVisible(visible: boolean): void;
  /**
   * Tell the parent to suppress its reveal-on-pointerdown for the current
   * pointer interaction (true) or allow it (false). Called synchronously at the
   * TOP of the child's pointerdown handler — before the event bubbles — so the
   * parent's handler sees the correct value. Also called false when the gesture
   * disarms (sustain window expiry or centre-tap disarm).
   */
  onRevealSuppressChange(suppress: boolean): void;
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
  onSetControlsVisible,
  onRevealSuppressChange,
}: CenterControlsProps): React.JSX.Element | null {
  // -------------------------------------------------------------------------
  // Shared mutable interaction state (refs so deferred handlers read live
  // values without re-arming listeners).
  // -------------------------------------------------------------------------

  /** Pointer type of the most recent pointerdown ("mouse", "pen", "touch"). */
  const pointerTypeRef = useRef<string>("mouse");
  /** Zone resolved at pointerdown; held for the deferred click / pointerup handler. */
  const zoneRef = useRef<Zone>("center");
  /**
   * Snapshot of controlsVisible taken at pointerdown, BEFORE the parent's
   * reveal-on-pointerdown lands (that reveal arrives in a later render so the
   * reactive prop still holds the pre-reveal value at this instant).
   */
  const wasControlsVisibleRef = useRef(false);

  // Desktop double-click: click counter + disambiguation timer.
  const clickCountRef = useRef(0);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // -------------------------------------------------------------------------
  // Touch edge-gesture phase machine (refs only — no re-render needed).
  // -------------------------------------------------------------------------

  /** Current phase of the touch edge gesture state machine. */
  const phaseRef = useRef<Phase>("idle");
  /** Direction of the active burst ("left" / "right"). */
  const dirRef = useRef<Zone | null>(null);
  /**
   * Accumulated seek magnitude in seconds for the current burst. Passed as
   * `displayTotal` to onSeekBy so the flash can show the running total.
   */
  const accumRef = useRef<number>(0);
  /**
   * Chrome visibility snapshotted at the first pointerdown of a gesture (when
   * phase === "idle"). Used to revert tap-1's optimistic toggle on promote and
   * to set the correct visibility on any subsequent disarm.
   */
  const gestureStartVisibleRef = useRef<boolean>(false);
  /** Raw pointer position at pointerdown — used by the swipe guard on pointerup. */
  const downXRef = useRef<number>(0);
  const downYRef = useRef<number>(0);
  /**
   * Single reusable timer for the touch phase machine. Doubles as the
   * activation timer (DOUBLE_CLICK_MS, pending phase) and the sustain timer
   * (SEEK_SUSTAIN_MS, armed phase). Cleared on promote / disarm / unmount.
   */
  const touchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Live mirror of `active` for deferred (setTimeout) callbacks — kept current
  // via an effect (the codebase's canPlayRef pattern) so we never close over a
  // stale gate value. Lets any pending timer bail if the gate closed during the
  // disambiguation / sustain window.
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  });

  // -------------------------------------------------------------------------
  // Pointer-down: zone + state capture
  // -------------------------------------------------------------------------

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      pointerTypeRef.current = e.pointerType || "mouse";

      // Zone: left 40% / centre 20% / right 40% of the element width.
      const rect = e.currentTarget.getBoundingClientRect();
      const frac = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
      zoneRef.current =
        frac < EDGE_ZONE_FRACTION
          ? "left"
          : frac > 1 - EDGE_ZONE_FRACTION
            ? "right"
            : "center";

      // Snapshot control-bar visibility BEFORE the parent's pointerdown handler
      // reveals it. This child handler fires first (bubbling) AND the parent's
      // reveal lands in a later render, so the reactive prop still holds the
      // PRE-reveal value at this instant.
      wasControlsVisibleRef.current = controlsVisible;

      if (e.pointerType !== "touch") return;

      // Touch-specific: record raw position for the swipe guard.
      downXRef.current = e.clientX;
      downYRef.current = e.clientY;

      // Suppress / allow the parent's reveal-on-pointerdown. Called synchronously
      // here (before the event bubbles) so the parent sees the correct value in
      // its own pointerdown handler.
      if (zoneRef.current !== "center") {
        onRevealSuppressChange(true);
      } else {
        onRevealSuppressChange(false);
      }

      // Capture the chrome state at the START of a fresh gesture (phase=idle).
      // If the user is mid-burst (pending/armed), gestureStartVisible stays from
      // the original tap-1 pointerdown so the revert lands at the right value.
      if (phaseRef.current === "idle") {
        gestureStartVisibleRef.current = controlsVisible;
      }
    },
    [controlsVisible, onRevealSuppressChange],
  );

  // -------------------------------------------------------------------------
  // Pointer-up: TOUCH gesture resolution (all zones)
  // -------------------------------------------------------------------------

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== "touch") return;
      if (!activeRef.current) return; // gate: bail if the layer went inert

      // Swipe guard: if the pointer moved more than TAP_MOVE_TOLERANCE_PX in
      // either axis, treat it as a swipe — ignore entirely. An active burst
      // survives (timer is NOT cleared) so subsequent clean taps still seek.
      if (
        Math.abs(e.clientX - downXRef.current) > TAP_MOVE_TOLERANCE_PX ||
        Math.abs(e.clientY - downYRef.current) > TAP_MOVE_TOLERANCE_PX
      ) {
        return;
      }

      const zone = zoneRef.current; // fixed at pointerdown
      const wasVisible = wasControlsVisibleRef.current;

      // -----------------------------------------------------------------------
      // CENTER zone: disarm any edge gesture, then toggle chrome if bar visible.
      // -----------------------------------------------------------------------
      if (zone === "center") {
        // Disarm: clear any pending activation or sustain timer, reset phase.
        if (touchTimerRef.current !== null) {
          clearTimeout(touchTimerRef.current);
          touchTimerRef.current = null;
        }
        phaseRef.current = "idle";
        accumRef.current = 0;

        // Allow the parent's reveal-on-pointerdown from here on.
        onRevealSuppressChange(false);

        // Centre chrome toggle: hide if the bar was visible when the tap started
        // (show is handled by the parent's unrestricted reveal-on-pointerdown).
        if (wasVisible) {
          onToggleControls();
        }
        return;
      }

      // -----------------------------------------------------------------------
      // EDGE zone (left / right): phase-machine resolution.
      // -----------------------------------------------------------------------
      const d = zone; // "left" | "right"

      if (phaseRef.current === "armed") {
        // ---- Burst: armed → seek again immediately ----
        if (d === dirRef.current) {
          // Same direction: accumulate.
          accumRef.current += skipSeconds;
        } else {
          // Direction switch: reset accumulator to a single step, update dir.
          accumRef.current = skipSeconds;
          dirRef.current = d;
        }
        onSeekBy(d === "left" ? -skipSeconds : skipSeconds, accumRef.current);

        // Restart the sustain window from zero.
        if (touchTimerRef.current !== null) clearTimeout(touchTimerRef.current);
        touchTimerRef.current = setTimeout(() => {
          // Sustain expires → disarm.
          phaseRef.current = "idle";
          accumRef.current = 0;
          touchTimerRef.current = null;
          if (!activeRef.current) return;
          onRevealSuppressChange(false);
        }, SEEK_SUSTAIN_MS);

      } else if (phaseRef.current === "pending") {
        // ---- Tap-2 within the activation window → PROMOTE ----
        // Revert tap-1's optimistic chrome toggle so the double-tap is
        // chrome-neutral (the parent's reveal-on-pointerdown from tap-2's
        // pointerdown is still suppressed so it cannot race the revert).
        onSetControlsVisible(gestureStartVisibleRef.current);

        dirRef.current = d;
        accumRef.current = skipSeconds;
        phaseRef.current = "armed";

        onSeekBy(d === "left" ? -skipSeconds : skipSeconds, accumRef.current);

        // Clear the activation timer; start the sustain window.
        if (touchTimerRef.current !== null) clearTimeout(touchTimerRef.current);
        touchTimerRef.current = setTimeout(() => {
          phaseRef.current = "idle";
          accumRef.current = 0;
          touchTimerRef.current = null;
          if (!activeRef.current) return;
          onRevealSuppressChange(false);
        }, SEEK_SUSTAIN_MS);

      } else {
        // ---- Tap-1 (phase === "idle") ----
        // Optimistic chrome toggle: act now without waiting on the activation
        // window. If no second tap arrives within DOUBLE_CLICK_MS the toggle
        // stays (lone edge tap). If tap-2 does arrive, PROMOTE reverts it.
        onSetControlsVisible(!gestureStartVisibleRef.current);
        phaseRef.current = "pending";

        touchTimerRef.current = setTimeout(() => {
          // Activation window expired: this was a lone tap-1. Its chrome toggle
          // stays (no revert). Phase returns to idle so the next tap starts fresh.
          if (phaseRef.current === "pending") {
            phaseRef.current = "idle";
          }
          touchTimerRef.current = null;
          // Note: onRevealSuppressChange is NOT called here — the next
          // pointerdown will set it fresh (contract note: "Tap-1's
          // onRevealSuppressChange(true) needs no explicit reset here").
        }, DOUBLE_CLICK_MS);
      }
    },
    [
      onToggleControls,
      onSeekBy,
      skipSeconds,
      onSetControlsVisible,
      onRevealSuppressChange,
    ],
  );

  // -------------------------------------------------------------------------
  // Click: DESKTOP gesture resolution (touch is a no-op here)
  // -------------------------------------------------------------------------

  const handleClick = useCallback(() => {
    if (!active) return;

    // Touch: pointerup owns ALL touch interactions. The browser fires a
    // synthetic click after pointerup on touch — bail immediately so the
    // desktop double-click path does not also fire.
    if (pointerTypeRef.current === "touch") return;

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
  }, [active, onTogglePlay, onFullscreen]);

  // Explicit centre button: a real control, no disambiguation. stopPropagation
  // keeps the surrounding layer's click handler from also firing.
  const handleButtonClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onTogglePlay();
    },
    [onTogglePlay],
  );

  // Clear all pending timers on unmount. While mounted-but-inert (gate closed)
  // the component returns null and the resolve guards bail on activeRef — so no
  // inert-transition effect is needed.
  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) clearTimeout(clickTimerRef.current);
      if (touchTimerRef.current !== null) clearTimeout(touchTimerRef.current);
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
      className="absolute inset-0 z-[15] touch-none"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onClick={handleClick}
    >
      {/* ---- Persistent centre button: ▶ while paused, ⏸ while playing (touch) ---- */}
      {showPersistentButton && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <button
            type="button"
            aria-label={showPlayButton ? WATCH_COPY.controlBar.play : WATCH_COPY.controlBar.pause}
            onClick={handleButtonClick}
            // Stop pointerdown/pointerup bubbling to the outer layer's own
            // handlers (handlePointerDown/handlePointerUp above) — otherwise a
            // touch tap on this button also resolves as a centre-zone tap on
            // the surrounding div, which (on pointerup, bar visible) hides the
            // chrome via onToggleControls. The button is a real control: it
            // must toggle play/pause ONLY, never the chrome.
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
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
