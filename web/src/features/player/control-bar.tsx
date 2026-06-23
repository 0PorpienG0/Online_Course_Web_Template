"use client";

// Lane D — ControlBar: presentational video control bar.
//
// Chrome: "Broadcast, remixed" (approved 2026-06-22 via /design-shotgun).
// Two-row layout over a bottom gradient:
//   Row 1: full-width Scrubber (brand-red progress + knob).
//   Row 2: play/pause · back-5s · forward-5s · volume (mute + slider) ·
//          time readout · [spacer] · speed pill (1×) · settings gear · fullscreen
//
// Volume is a three-state icon (mute / level 1 / level 2) — the shared VolumeGlyph.
//
// Brand accent is #ff3b30 (the player is a dark surface over video, so colours
// are literal here rather than theme tokens).
//
// What it does NOT own (belongs to the parent CoursePlayer or a later agent):
//   • auto-hide logic
//   • global keyboard shortcut handling (the gear's shortcut panel is just a
//     reference card; the handlers live in CoursePlayer)
//   • centred buffering spinner
//   • pseudo-fullscreen exit overlay
//
// Speed control (decision D-UI-3; "mono" panel, flat translucent dark surface
// approved 2026-06-23 — superseding the earlier frosted "hairline glass"):
//   A single pill button (aria-label "Speed") shows the active rate. Clicking
//   opens an anchored panel (monochrome black & white, no accent):
//     - One-line header: "Speed" label (+ " · Normal" only at 1.0×) on the left,
//       two-decimal rate readout (white→light-gray gradient text) on the right.
//     - A custom 2px white hairline slider (white fill + plain white circle
//       thumb, no outline ring): continuous 0.25–3.0, step 0.05.
//     - Five quiet text presets: 1× / 1.25× / 1.5× / 2× / 3× (active = solid
//       white; snap-to shortcuts). The −/+ steppers were dropped — the slider
//       handles fine adjustment.
//   On mobile (< 640px) the same content renders as a full-width bottom-sheet
//   (grip + header + close) with a dark scrim. Both dismiss via outside click /
//   Escape.
//
// Settings gear (the remix's "real settings menu"):
//   A root list whose rows drill into nested sub-panels (panel state):
//   "Quality" and "Skip" are interactive choosers; "Keyboard shortcuts" opens an
//   in-player reference card. Speed has been moved to the inline rich panel and
//   is NOT in the gear menu. The Quality row is hidden when the stream has a
//   single level; the Skip row is always present (no manifest dependency).
//   Closes (and resets to root) on outside click / Escape.

import { useEffect, useRef, useState } from "react";
import type { PlayerControlsState, PlayerControls } from "./use-player-controls";
import type { UseFullscreenResult } from "./use-fullscreen";
import { Scrubber } from "./scrubber";
import { TimeReadout } from "./time-readout";
import { VolumeGlyph } from "./volume-glyph";

// ---------------------------------------------------------------------------
// Icons — inline SVGs traced 1:1 from the approved mockup
// (designs/player-chrome-20260622/design-board-v2.html) so the chrome matches
// the demo exactly rather than approximating with a generic icon set.
// All render at 20×20 (size-5) inside the 38px icon buttons.
// ---------------------------------------------------------------------------

const ICON_CLASS = "size-5";

/** Stroke-style icon: double chevron pointing left ("Back 5s"). */
function IconBack5() {
  return (
    <svg className={ICON_CLASS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M11 7L6 12l5 5M18 7l-5 5 5 5" />
    </svg>
  );
}

/** Stroke-style icon: double chevron pointing right ("Forward 5s"). */
function IconForward5() {
  return (
    <svg className={ICON_CLASS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M13 7l5 5-5 5M6 7l5 5-5 5" />
    </svg>
  );
}

function IconPlay() {
  return (
    <svg className={ICON_CLASS} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function IconPause() {
  return (
    <svg className={ICON_CLASS} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

// Volume is a three-state icon (decision D-UI: mute / level 1 / level 2), now
// shared with the VolumeFlash HUD via ./volume-glyph so the two never drift.

/**
 * Classic toothed cog (stroke style) — reads unmistakably as "settings".
 * Replaces the earlier 8-spoke glyph, which radiated spokes from a hub and so
 * rendered more like a sun than a gear. Drawn in the same 2px stroke style as
 * the skip/fullscreen icons so it sits consistently in the bar.
 */
function IconSettings() {
  return (
    <svg className={ICON_CLASS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Four outward corners ("Enter fullscreen"). Traced from the mockup. */
function IconFullscreen() {
  return (
    <svg className={ICON_CLASS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </svg>
  );
}

/** Four inward corners ("Exit fullscreen") — the inverse of IconFullscreen. */
function IconExitFullscreen() {
  return (
    <svg className={ICON_CLASS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Speed slider bounds and step (spec: 0.25–3.0, step 0.05).
 * SPEED_MIN/MAX are the hard clamp limits; SPEED_STEP is the slider step.
 */
const SPEED_MIN = 0.25;
const SPEED_MAX = 3.0;
const SPEED_STEP = 0.05;

/**
 * Preset chips shown below the slider. Tapping snaps to that exact rate.
 * Intentionally a subset of the continuous range — dragging to a non-preset
 * value will light no chip.
 */
const SPEED_PRESETS = [1.0, 1.25, 1.5, 2.0, 3.0] as const;

/**
 * Resolutions the manual Quality menu is allowed to offer. Bunny's master
 * playlist may also carry intermediate renditions (e.g. 240p / 480p); those are
 * still used by ABR on Auto, but are hidden from the manual chooser so the menu
 * reads exactly 360p · 720p · 1080p · Auto. (Trim Bunny encoding + re-encode to
 * drop them from ABR entirely.)
 */
const QUALITY_MENU_HEIGHTS: ReadonlySet<number> = new Set([360, 720, 1080]);

/**
 * Selectable skip intervals (seconds) offered in the gear's "Skip" sub-panel.
 * The chosen value drives the back/forward buttons, the keyboard ←/→ + J/L
 * shortcuts, AND the touch edge double-tap — every relative seek in the player
 * uses ONE of these. Exported so CoursePlayer's localStorage-backed store
 * validates against the same set. DEFAULT_SKIP_SECONDS is the value used before
 * the user ever picks one.
 */
export const SKIP_SECONDS_OPTIONS = [5, 10, 15, 30] as const;
export const DEFAULT_SKIP_SECONDS = 10;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A selectable HLS rendition, derived from hls.levels in CoursePlayer. */
export interface QualityLevel {
  /** hls.js level index (used as the value passed to onQualityChange). */
  index: number;
  /** Vertical resolution in px, e.g. 1080. */
  height: number;
}

export interface ControlBarProps {
  /** Passed straight through to <Scrubber> for direct video element reads. */
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Mirrored media state from usePlayerControls. */
  state: PlayerControlsState;
  /** Gated imperative commands from usePlayerControls. */
  controls: PlayerControls;
  /**
   * Relative skip for the Back/Forward buttons (± the configured skipSeconds).
   * Distinct from controls.seekBy so it can route through CoursePlayer's seek
   * choke point, which also pulses the seek flash. Keep this and the
   * keyboard/touch seeks in sync — all three are the discrete sources that flash.
   */
  onSkip(seconds: number): void;
  /**
   * Current skip interval (seconds) — one of SKIP_SECONDS_OPTIONS. Drives the
   * Back/Forward button magnitude + aria-labels, the shortcut-card text, and the
   * checked row in the gear's Skip sub-panel.
   */
  skipSeconds: number;
  /** Called when the user picks a new skip interval from the gear's Skip sub-panel. */
  onSkipSecondsChange(seconds: number): void;
  /** Fullscreen state + commands from useFullscreen. */
  fullscreen: UseFullscreenResult;
  /**
   * Gates the play button and the Scrubber. False until the watermark overlay
   * signals ready AND the protection status is "ok".
   */
  canPlay: boolean;
  /** Current playback rate. Shown on the pill; used to highlight the active chip. */
  playbackRate: number;
  /** Called when the user changes the speed (slider, preset chip, or stepper). */
  onPlaybackRateChange(rate: number): void;
  /**
   * Available quality renditions from the HLS manifest. Empty or single-entry
   * means the Quality control is hidden (nothing to switch between).
   */
  qualityLevels: QualityLevel[];
  /** Selected quality: -1 = Auto (ABR), otherwise a level index. */
  currentQuality: number;
  /** Called when the user picks a quality (or Auto = -1) from the gear submenu. */
  onQualityChange(level: number): void;
  /**
   * Level index hls.js is actually playing (from LEVEL_SWITCHED); -1 until the
   * first switch. Used only to annotate the Auto row with the live resolution
   * (e.g. "Auto (1080p)"). Distinct from currentQuality, which is the user's
   * selection.
   */
  activeQuality: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Clamp rate to [SPEED_MIN, SPEED_MAX] and round to two decimal places to
 * eliminate floating-point drift (e.g. 0.05 + 0.05 + … → 1.0000000000000002).
 */
function clampRate(rate: number): number {
  return Math.round(Math.max(SPEED_MIN, Math.min(SPEED_MAX, rate)) * 100) / 100;
}

/** Format a rate for display with exactly two decimals, e.g. 1.5 → "1.50x". */
function formatRate(rate: number): string {
  return rate.toFixed(2) + "x";
}

// ---------------------------------------------------------------------------
// SpeedPanel — the rich speed control (shared content for popover + sheet)
// ---------------------------------------------------------------------------

interface SpeedPanelContentProps {
  playbackRate: number;
  onPlaybackRateChange(rate: number): void;
  onClose(): void;
}

/**
 * Inner content of the speed panel — shared between the desktop popover and the
 * mobile bottom-sheet so both render identically without code duplication.
 *
 * Layout ("mono" panel, monochrome black & white):
 *   1. One-line header: "Speed" label (+ " · Normal" at 1.0×) left, two-decimal
 *      gradient readout right.
 *   2. A custom 2px white hairline slider (white fill + plain white circle thumb,
 *      no outline ring); continuous 0.25–3.0, step 0.05.
 *   3. Row of five quiet text presets: 1× / 1.25× / 1.5× / 2× / 3× (active =
 *      solid white).
 *
 * The custom slider is a styled track/fill/thumb with a transparent native
 * <input type="range"> stretched over it: the input owns interaction +
 * accessibility (keyboard, drag, aria), the divs own the look. `sliderPct`
 * positions the fill width and the thumb's left edge.
 */
function SpeedPanelContent({
  playbackRate,
  onPlaybackRateChange,
  onClose,
}: SpeedPanelContentProps) {
  // Position of the current rate along the track, 0–100%.
  const sliderPct = ((playbackRate - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)) * 100;

  return (
    <div className="px-[18px] py-4">
      {/* ---- Header: label (+ "· Normal" at 1.0×) · gradient readout ---- */}
      <div className="mb-[13px] flex items-baseline justify-between">
        <span className="text-[12px] tracking-[0.02em] text-[#9aa0ad]">
          Speed
          {/* "Normal" kept in its own node so it stays addressable by text. */}
          {playbackRate === 1.0 && (
            <>
              <span aria-hidden> · </span>
              <span>Normal</span>
            </>
          )}
        </span>
        <span className="bg-gradient-to-b from-white to-[#d3d7df] bg-clip-text text-[19px] font-semibold tabular-nums text-transparent">
          {formatRate(playbackRate)}
        </span>
      </div>

      {/* ---- Custom hairline slider ----
          The visible rail/fill/thumb are pointer-events-none; the transparent
          native range input on top handles all interaction and a11y. Step is
          0.05 so 1/100 rounding in clampRate keeps the value grid-aligned. */}
      <div className="relative flex h-4 w-full cursor-pointer items-center">
        <div className="absolute inset-x-0 h-0.5 rounded-full bg-white/[0.15]" />
        <div
          className="absolute left-0 h-0.5 rounded-full bg-white"
          style={{ width: `${sliderPct}%` }}
        />
        <div
          className="pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.4)]"
          style={{ left: `${sliderPct}%` }}
        />
        <input
          type="range"
          aria-label="Playback speed"
          aria-valuetext={formatRate(playbackRate)}
          min={SPEED_MIN}
          max={SPEED_MAX}
          step={SPEED_STEP}
          value={playbackRate}
          onChange={(e) => onPlaybackRateChange(clampRate(Number(e.target.value)))}
          className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>

      {/* ---- Preset row (quiet text buttons; active = solid white) ---- */}
      <div className="mt-3.5 flex items-center justify-between">
        {SPEED_PRESETS.map((preset) => {
          const isActive = playbackRate === preset;
          return (
            <button
              key={preset}
              type="button"
              aria-label={`Set speed to ${preset}`}
              aria-pressed={isActive}
              onClick={() => {
                onPlaybackRateChange(preset);
                onClose();
              }}
              className={`cursor-pointer px-[3px] py-[5px] text-[12px] leading-none transition-colors ${
                isActive
                  ? "font-bold text-white"
                  : "font-medium text-[#9aa0ad] hover:text-white"
              }`}
            >
              {preset === 1.0 ? "1×" : `${preset}×`}
            </button>
          );
        })}
      </div>
    </div>
  );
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
  onSkip,
  skipSeconds,
  onSkipSecondsChange,
  fullscreen,
  canPlay,
  playbackRate,
  onPlaybackRateChange,
  qualityLevels,
  currentQuality,
  onQualityChange,
  activeQuality,
}: ControlBarProps): React.JSX.Element {
  // Speed panel open/closed state — local UI state only.
  const [speedOpen, setSpeedOpen] = useState(false);
  // Settings gear menu: which panel is showing. "root" is the top-level list;
  // "quality" / "shortcuts" are nested sub-panels. Speed was removed from the
  // gear menu (it now lives in the inline rich panel).
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [panel, setPanel] = useState<"root" | "quality" | "skip" | "shortcuts">(
    "root",
  );

  // Keyboard shortcuts reference shown in the gear's shortcut panel. The skip
  // rows reflect the live interval so the card never drifts from real behaviour.
  const shortcuts: ReadonlyArray<{ keys: string; action: string }> = [
    { keys: "Space / K", action: "Play / pause" },
    { keys: "← / →", action: `Skip ${skipSeconds}s back / forward` },
    { keys: "J / L", action: `Skip ${skipSeconds}s back / forward` },
    { keys: "↑ / ↓", action: "Volume up / down" },
    { keys: "M", action: "Mute / unmute" },
    { keys: "F", action: "Fullscreen" },
  ];

  const settingsWrapRef = useRef<HTMLDivElement>(null);
  const speedWrapRef = useRef<HTMLDivElement>(null);

  // Derived: muted OR volume at zero both show the "muted" icon / Unmute label.
  const isMuted = state.muted || state.volume === 0;

  // Quality menu, ascending; the Auto row is rendered last, below these.
  // Prefer the allowlisted heights (360/720/1080) so the chooser reads cleanly;
  // but if the manifest reports none of them (non-standard heights), fall back
  // to ALL renditions rather than hiding the menu. Intermediate renditions stay
  // available to ABR regardless — the filter only affects the manual chooser.
  const ascending = [...qualityLevels].sort((a, b) => a.height - b.height);
  const allowed = ascending.filter((l) => QUALITY_MENU_HEIGHTS.has(l.height));
  const qualitySorted = allowed.length > 0 ? allowed : ascending;
  // Switchable whenever the manifest exposes more than one rendition.
  const hasQuality = qualityLevels.length > 1;
  // While on Auto, annotate with the resolution ABR is actually playing
  // ("Auto (1080p)"); fall back to a plain "Auto" before the first level switch
  // (or whenever the active height is unknown).
  const activeHeight = qualityLevels.find((l) => l.index === activeQuality)?.height;
  const autoLabel =
    currentQuality === -1 && activeHeight ? `Auto (${activeHeight}p)` : "Auto";
  const currentQualityLabel =
    currentQuality === -1
      ? autoLabel
      : `${qualityLevels.find((l) => l.index === currentQuality)?.height ?? "?"}p`;

  // Convenience: close the whole gear menu and reset to the root panel.
  const closeSettings = () => {
    setSettingsOpen(false);
    setPanel("root");
  };

  // Close the gear menu (resetting to root) on outside click / Escape.
  //
  // We detect outside clicks on `pointerdown`, NOT `click`. This is load-bearing:
  // tapping a root row (e.g. "Quality") changes `panel`, which unmounts
  // the row block — including the very button that was clicked. With a `click`
  // listener the browser flushes that re-render before the click finishes
  // bubbling to document, so `contains(e.target)` checks a now-detached node,
  // returns false, and the menu wrongly closes (you can never reach a
  // sub-panel). `pointerdown` fires before the row's onClick runs, so
  // containment is evaluated while the node is still mounted.
  useEffect(() => {
    if (!settingsOpen) return;

    function onPointerDown(e: PointerEvent) {
      if (!settingsWrapRef.current?.contains(e.target as Node)) {
        closeSettings();
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        closeSettings();
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [settingsOpen]);

  // Same outside-dismiss for the inline speed panel. Uses `pointerdown` for
  // consistency with the gear menu above.
  useEffect(() => {
    if (!speedOpen) return;

    function onPointerDown(e: PointerEvent) {
      if (!speedWrapRef.current?.contains(e.target as Node)) {
        setSpeedOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSpeedOpen(false);
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [speedOpen]);

  // Shared icon-button styling — matches the mockup's .iconbtn exactly:
  // 38×38, 4px radius, bare icon that lights up to rgba(255,255,255,.12) on hover.
  const iconBtn =
    "flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded text-white transition-colors hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-40";

  // Text-button styling — matches the mockup's .txtbtn (13px, 7px/9px padding).
  const txtBtn =
    "cursor-pointer rounded px-[9px] py-[7px] text-[13px] leading-none text-white transition-colors hover:bg-white/[0.12]";

  // Shared menu/panel surface — flat translucent dark, no glass/blur (approved
  // 2026-06-23, superseding the frosted "hairline glass" surface). A plain ~80%
  // opacity fill replaces the backdrop-blur + saturate. Used by the speed
  // popover/sheet AND the settings gear menus so the whole chrome stays
  // consistent. At 0.80 with no blur, text stays legible on typical frames; the
  // drop shadow (no border) keeps the panel edge defined over bright video.
  const menuPanel =
    "rounded-[14px] bg-[#181c24]/80 text-[#f4f5f7] shadow-[0_16px_50px_rgba(0,0,0,0.5)]";

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex w-full flex-col gap-1.5 bg-gradient-to-t from-black/[0.78] via-black/40 to-transparent px-3 pb-2 pt-6">
      {/* ---- Row 1: full-width scrubber ---- */}
      <Scrubber videoRef={videoRef} onSeek={controls.seek} disabled={!canPlay} />

      {/* ---- Row 2: transport + controls (40px tall, 6px gaps — per mockup) ----
          Transport order (decision D-UI): play · back-5s · forward-5s. */}
      <div className="flex h-10 w-full items-center gap-1.5">
        {/* ---- Play / Pause ---- */}
        <button
          type="button"
          aria-label={state.isPlaying ? "Pause" : "Play"}
          disabled={!canPlay}
          onClick={controls.togglePlay}
          className={iconBtn}
        >
          {state.isPlaying ? <IconPause /> : <IconPlay />}
        </button>

        {/* ---- Back (configured interval) ---- */}
        <button
          type="button"
          aria-label={`Back ${skipSeconds} seconds`}
          disabled={!canPlay}
          onClick={() => onSkip(-skipSeconds)}
          className={iconBtn}
        >
          <IconBack5 />
        </button>

        {/* ---- Forward (configured interval) ---- */}
        <button
          type="button"
          aria-label={`Forward ${skipSeconds} seconds`}
          disabled={!canPlay}
          onClick={() => onSkip(skipSeconds)}
          className={iconBtn}
        >
          <IconForward5 />
        </button>

        {/* ---- Volume: mute button + expanding slider ---- */}
        <div className="group/vol flex shrink-0 items-center">
          <button
            type="button"
            aria-label={isMuted ? "Unmute" : "Mute"}
            onClick={controls.toggleMute}
            className={iconBtn}
          >
            <VolumeGlyph muted={state.muted} volume={state.volume} className={ICON_CLASS} />
          </button>
          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={1}
            step={0.05}
            value={state.muted ? 0 : state.volume}
            onChange={(e) => controls.setVolume(Number(e.target.value))}
            className="h-1 w-0 cursor-pointer accent-white opacity-0 transition-all duration-150 group-hover/vol:mx-2 group-hover/vol:w-[60px] group-hover/vol:opacity-100 focus-visible:mx-2 focus-visible:w-[60px] focus-visible:opacity-100"
          />
        </div>

        {/* ---- Time readout (inline, per mockup) ----
            Isolated subscriber leaf (D6): only this span re-renders at 4 Hz. */}
        <TimeReadout videoRef={videoRef} />

        {/* ---- Spacer ---- */}
        <span className="ml-auto" />

        {/* ---- Speed pill + rich panel ----------------------------------------
            Desktop (≥ sm): ~280px popover pinned to the player's bottom-right corner.
            Mobile (< sm):  full-width bottom-sheet with a dark scrim.

            The same <SpeedPanelContent> renders in both containers so logic
            lives in one place. The desktop wrapper uses `hidden sm:block`; the
            mobile scrim + sheet uses `block sm:hidden`.
        ---- */}
        {/* The pill wrapper is intentionally NOT `relative`: that lets the
            desktop popover below anchor to the nearest positioned ancestor —
            the full-width control-bar wrapper (absolute inset-x-0 bottom-0 in
            course-player) — so `right-0 bottom-full` lands it in the player's
            bottom-right corner rather than floating above the pill mid-bar.
            speedWrapRef still wraps pill + popover in the DOM, so the
            outside-click containment check is unaffected. */}
        <div className="shrink-0" ref={speedWrapRef}>
          {/* Pill button — always visible, same on desktop and mobile. */}
          <button
            type="button"
            aria-label="Speed"
            aria-haspopup="true"
            aria-expanded={speedOpen}
            onClick={() => setSpeedOpen((prev) => !prev)}
            className={txtBtn}
          >
            {playbackRate}×
          </button>

          {/* ---- Desktop popover (hidden below sm breakpoint) ----
              Anchored to the player's bottom-right corner (see wrapper note
              above). mr-3 insets it to match the control bar's px-3 padding;
              bottom-16 sits it just above the control row (≈row height + pb-2)
              rather than above the whole bar. */}
          {speedOpen && (
            <div className={`hidden sm:block absolute bottom-16 right-0 mr-3 w-[280px] overflow-hidden ${menuPanel}`}>
              <SpeedPanelContent
                playbackRate={playbackRate}
                onPlaybackRateChange={onPlaybackRateChange}
                onClose={() => setSpeedOpen(false)}
              />
            </div>
          )}
        </div>

        {/* ---- Mobile bottom-sheet (shown below sm breakpoint) ---- */}
        {speedOpen && (
          <>
            {/* Dark scrim — tapping dismisses the sheet. It is a <button> so
                keyboard and screen-reader users can dismiss without focusing the ✕. */}
            <button
              type="button"
              aria-label="Close speed panel"
              onClick={() => setSpeedOpen(false)}
              className="fixed inset-0 z-40 cursor-pointer bg-black/60 sm:hidden"
            />
            {/* Sheet — slides up from the viewport bottom. */}
            <div
              className={`fixed inset-x-0 bottom-0 z-50 sm:hidden w-full overflow-hidden ${menuPanel} rounded-b-none`}
            >
              {/* Grab handle */}
              <div className="mx-auto mt-2.5 h-1 w-[34px] rounded-full bg-white/20" />
              {/* Header with close button */}
              <div className="flex items-center justify-between px-[18px] pb-0 pt-3">
                <span className="text-[13px] font-semibold text-[#f4f5f7]">Playback speed</span>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setSpeedOpen(false)}
                  className="flex h-7 w-7 items-center justify-center rounded text-[#9aa0ad] cursor-pointer transition-colors hover:bg-white/[0.07] hover:text-white"
                >
                  <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <SpeedPanelContent
                playbackRate={playbackRate}
                onPlaybackRateChange={onPlaybackRateChange}
                onClose={() => setSpeedOpen(false)}
              />
            </div>
          </>
        )}

        {/* ---- Settings gear + nested menu (quality / shortcuts) ----
            Speed has been removed from this menu. Quality lives ONLY here.

            Like the speed pill, this wrapper is intentionally NOT `relative`:
            the menu panels below anchor to the full-width control-bar wrapper
            instead, so `bottom-16 right-0 mr-3` pins them to the player's
            bottom-right corner — the same position as the speed popover.
            settingsWrapRef still wraps the gear + panels in the DOM, so the
            outside-click containment check is unaffected. */}
        <div className="shrink-0" ref={settingsWrapRef}>
          <button
            type="button"
            aria-label="Settings"
            aria-haspopup="true"
            aria-expanded={settingsOpen}
            onClick={() => {
              setSettingsOpen((prev) => !prev);
              setPanel("root");
            }}
            className={iconBtn}
          >
            <IconSettings />
          </button>

          {/* Root panel: rows that drill into sub-panels. */}
          {settingsOpen && panel === "root" && (
            <div
              role="menu"
              className={`absolute bottom-16 right-0 mr-3 w-[232px] overflow-hidden p-1.5 ${menuPanel}`}
            >
              {hasQuality && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setPanel("quality")}
                  className="flex w-full items-center justify-between rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07]"
                >
                  <span>Quality</span>
                  <span className="text-[#9aa0ad]">{currentQualityLabel} ›</span>
                </button>
              )}
              {/* Skip interval — always available (no manifest dependency). */}
              <button
                type="button"
                role="menuitem"
                onClick={() => setPanel("skip")}
                className="flex w-full items-center justify-between rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07]"
              >
                <span>Skip</span>
                <span className="text-[#9aa0ad]">{skipSeconds}s ›</span>
              </button>
              {/* Separator between the choosers and the reference card. */}
              <div className="mx-1.5 my-[5px] h-px bg-white/10" />
              <button
                type="button"
                role="menuitem"
                onClick={() => setPanel("shortcuts")}
                className="flex w-full items-center justify-between rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07]"
              >
                <span>Keyboard shortcuts</span>
                <span className="text-[#9aa0ad]">?</span>
              </button>
            </div>
          )}

          {/* Quality sub-panel: each rendition (lowest first) then Auto last. */}
          {settingsOpen && panel === "quality" && (
            <div
              role="menu"
              className={`absolute bottom-16 right-0 mr-3 w-[232px] overflow-hidden p-1.5 ${menuPanel}`}
            >
              <button
                type="button"
                onClick={() => setPanel("root")}
                className="mb-1 flex w-full items-center gap-2 rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07]"
              >
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                  <path d="M15 6l-6 6 6 6" />
                </svg>
                <span>Quality</span>
              </button>
              <div className="mx-1.5 mb-1 h-px bg-white/10" />
              {qualitySorted.map((level) => (
                <button
                  key={level.index}
                  type="button"
                  role="menuitemradio"
                  aria-checked={level.index === currentQuality}
                  aria-label={`Set quality to ${level.height}p`}
                  onClick={() => {
                    onQualityChange(level.index);
                    closeSettings();
                  }}
                  className={`flex w-full items-center justify-between rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07] ${
                    level.index === currentQuality ? "text-white" : ""
                  }`}
                >
                  <span>{level.height}p</span>
                  {level.index === currentQuality && <span aria-hidden>✓</span>}
                </button>
              ))}
              <button
                type="button"
                role="menuitemradio"
                aria-checked={currentQuality === -1}
                aria-label="Set quality to Auto"
                onClick={() => {
                  onQualityChange(-1);
                  closeSettings();
                }}
                className={`flex w-full items-center justify-between rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07] ${
                  currentQuality === -1 ? "text-white" : ""
                }`}
              >
                <span>{autoLabel}</span>
                {currentQuality === -1 && <span aria-hidden>✓</span>}
              </button>
            </div>
          )}

          {/* Skip-interval sub-panel: one radio row per SKIP_SECONDS_OPTIONS. */}
          {settingsOpen && panel === "skip" && (
            <div
              role="menu"
              className={`absolute bottom-16 right-0 mr-3 w-[232px] overflow-hidden p-1.5 ${menuPanel}`}
            >
              <button
                type="button"
                onClick={() => setPanel("root")}
                className="mb-1 flex w-full items-center gap-2 rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07]"
              >
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                  <path d="M15 6l-6 6 6 6" />
                </svg>
                <span>Skip</span>
              </button>
              <div className="mx-1.5 mb-1 h-px bg-white/10" />
              {SKIP_SECONDS_OPTIONS.map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  role="menuitemradio"
                  aria-checked={seconds === skipSeconds}
                  aria-label={`Set skip interval to ${seconds} seconds`}
                  onClick={() => {
                    onSkipSecondsChange(seconds);
                    closeSettings();
                  }}
                  className={`flex w-full items-center justify-between rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07] ${
                    seconds === skipSeconds ? "text-white" : ""
                  }`}
                >
                  <span>{seconds}s</span>
                  {seconds === skipSeconds && <span aria-hidden>✓</span>}
                </button>
              ))}
            </div>
          )}

          {/* Keyboard shortcuts sub-panel. */}
          {settingsOpen && panel === "shortcuts" && (
            <div className={`absolute bottom-16 right-0 mr-3 w-64 overflow-hidden p-1.5 ${menuPanel}`}>
              <button
                type="button"
                onClick={() => setPanel("root")}
                className="mb-1 flex w-full items-center gap-2 rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07]"
              >
                <svg
                  className="size-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden
                >
                  <path d="M15 6l-6 6 6 6" />
                </svg>
                <span>Keyboard shortcuts</span>
              </button>
              <div className="mx-1.5 mb-1 h-px bg-white/10" />
              <dl className="px-1 py-1">
                {shortcuts.map((s) => (
                  <div
                    key={s.keys}
                    className="flex items-center justify-between px-2 py-1 text-[13px]"
                  >
                    <dt className="text-[#9aa0ad]">{s.action}</dt>
                    <dd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-[#f4f5f7]">
                      {s.keys}
                    </dd>
                  </div>
                ))}
              </dl>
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
          className={iconBtn}
        >
          {fullscreen.isFullscreen ? <IconExitFullscreen /> : <IconFullscreen />}
        </button>
      </div>
    </div>
  );
}
