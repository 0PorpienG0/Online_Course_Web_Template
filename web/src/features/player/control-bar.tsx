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
// Brand accent is --player-accent, the dark-safe ember-derived token (the
// player is a dark surface over video, so it speaks the --player-* tier
// rather than the light-theme app tokens).
//
// What it does NOT own (belongs to the parent CoursePlayer or a later agent):
//   • auto-hide logic
//   • global keyboard shortcut handling (the gear's shortcut panel is just a
//     reference card; the handlers live in CoursePlayer)
//   • centred buffering spinner
//   • pseudo-fullscreen exit overlay
//
// Speed control (decision D-UI-3; "mono" panel, flat translucent dark surface
// approved 2026-06-23 — superseding the earlier frosted "hairline glass").
// That specific recipe is now variant "v1" of the Phase 5 panel-surface
// exploration (`?sheetVariant=v1|v2|v3` on /watch/[lessonId]; see
// panel-surface.ts) — v2 deliberately relitigates the frosted-glass option
// this decision once rejected, v3 is a third "elevated card" take. Content/
// behaviour is unchanged across all three; only the container/row surface
// (radius, fill, border, blur, shadow, divider strategy, active-row
// treatment) varies.
//   A single pill button (aria-label "Speed") shows the active rate. Clicking
//   opens an anchored panel (monochrome black & white, no accent):
//     - One-line header: "Speed" label (+ " · Normal" only at 1.0×) on the left,
//       two-decimal rate readout (white→light-gray gradient text) on the right.
//     - A custom 2px white hairline slider (white fill + plain white circle
//       thumb, no outline ring): continuous 0.25–3.0, step 0.05.
//     - Five quiet text presets: 1× / 1.25× / 1.5× / 2× / 3× (active = solid
//       white; snap-to shortcuts). The −/+ steppers were dropped — the slider
//       handles fine adjustment.
//   Decision D10 (reverses D9): on a TOUCH device in WINDOWED mode the panel
//   renders as a BottomSheet portalled to document.body (escaping the
//   overflow-hidden @container/player frame). On NON-touch OR in fullscreen the
//   existing anchored popover is used: width-capped, bottom-[52px], fits inside
//   the short portrait frame. Dismisses via outside click / Escape / scrim tap.
//
//   Phone player (decision D4–D8): on a TOUCH device whose player FRAME is
//   < 480px wide (measured via the `@container/player` container query on the
//   frame, gated by the isTouch prop), the bar drops the bottom play/pause,
//   back, forward and the entire volume control (mute button + level slider)
//   (their fallbacks are the center play/pause + edge double-tap seek + hardware
//   volume/mute) and grows the surviving icon buttons + scrubber hit area to
//   comfortable touch targets. Dropped controls stay MOUNTED and are CSS-hidden
//   only, so DOM-querying tests pass.
//
// Settings gear (the remix's "real settings menu"):
//   A root list whose rows drill into nested sub-panels (panel state):
//   "Quality" and "Skip" are interactive choosers; "Keyboard shortcuts" opens an
//   in-player reference card. Speed has been moved to the inline rich panel and
//   is NOT in the gear menu. The Quality row is hidden when the stream has a
//   single level; the Skip row is always present (no manifest dependency).
//   Closes (and resets to root) on outside click / Escape.

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { PlayerControlsState, PlayerControls } from "./use-player-controls";
import type { UseFullscreenResult } from "./use-fullscreen";
import { Scrubber } from "./scrubber";
import { TimeReadout } from "./time-readout";
import { VolumeGlyph } from "./volume-glyph";
import { BottomSheet } from "./bottom-sheet";
import {
  panelDividerClassName,
  panelRowClassName,
  panelSurfaceClassName,
  resolveSheetVariant,
} from "./panel-surface";
import type { ThumbnailFrame } from "./thumbnail-frame";
import type { NormalizedChapter } from "./chapters";
import { formatTime } from "./format-time";
import { isIOS } from "@/shared/utils/is-ios";
import { WATCH_COPY } from "./watch-copy";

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
   * Coarse-pointer (touch) device, from CoursePlayer's pointer store. Gates the
   * "phone player" treatment: at container widths < 480px on a touch device the
   * bar drops redundant transport/volume controls (their fallbacks are the
   * center play/pause + edge double-tap seek + hardware volume, all touch-only)
   * and enlarges the survivors' touch targets. A narrow *desktop* window keeps
   * the full bar — it has no gesture fallbacks and the bar fits down to ~440px.
   * SSR/default false, so phone treatment applies only post-hydration.
   */
  isTouch: boolean;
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
  /**
   * True when the viewport is narrower than 768px (max-width: 768px media query).
   * Gates the bottom-sheet path along with `isTouch` and `!fullscreen.isFullscreen`.
   * Wide-touch devices (e.g. iPad landscape) get the anchored popover instead.
   * SSR/default true via renderBar helper; supplied by CoursePlayer's viewport store.
   */
  viewportNarrow: boolean;
  /**
   * Called whenever `speedOpen || settingsOpen` transitions (true = any menu open,
   * false = all menus closed). Fires for BOTH the bottom-sheet path and the
   * anchored-popover path so CoursePlayer can pin the control bar visible whenever
   * any overlay is open.
   */
  onMenuOpenChange?: (open: boolean) => void;
  /**
   * Resolves a playback time (seconds) to a ThumbnailFrame crop descriptor, or
   * null when unavailable. Passed straight through to <Scrubber>; supplied by
   * CoursePlayer's useThumbnailTrack hook. Optional + fail-soft: when absent
   * or returning null the Scrubber falls back to a timestamp-only tooltip.
   */
  thumbnailFor?: (time: number) => ThumbnailFrame | null;
  /**
   * Returns token-signed neighbor sprite-sheet URLs to prefetch for a given
   * playback time. Passed straight through to <Scrubber>; supplied by
   * CoursePlayer's useThumbnailPrefetch hook. Optional + fail-soft.
   */
  prefetchUrlsFor?: (time: number) => string[];
  /**
   * Suppress-the-center-▶ signal from the Scrubber. Passed straight through;
   * CoursePlayer lifts it into state and feeds it to <CenterControls> so the
   * center play button is hidden for the whole scrub gesture (pause-on-scrub
   * flips the play mirror to paused mid-drag, which would otherwise pop the
   * button up over the thumbnail preview). Optional + fail-soft.
   */
  onScrubbingChange?: (scrubbing: boolean) => void;
  /**
   * Seek-preview visibility signal from the Scrubber (true on hover OR drag,
   * false when the preview card clears). Passed straight through; CoursePlayer
   * lifts it into state so authoring can hide the Add-chapter button while the
   * floating preview card is on screen. Optional + fail-soft.
   */
  onPreviewActiveChange?: (active: boolean) => void;
  /**
   * Normalized chapters (duration-resolved) from CoursePlayer. Widget is hidden
   * when length < 2. Default [] so existing renders are unaffected.
   */
  chapters?: NormalizedChapter[];
  /**
   * Index of the active chapter (CoursePlayer's currentChapterIndex).
   * -1 before the first timeupdate tick. Default -1.
   */
  currentChapterIndex?: number;
  /** Seek to a chapter's start time. Wired to controls.seek in CoursePlayer. */
  onSeekToChapter?: (start: number) => void;
  /** Previous-chapter nav (double-back semantics live in CoursePlayer). */
  onPrevChapter?: () => void;
  /** Next-chapter nav. */
  onNextChapter?: () => void;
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
        <span className="text-[12px] tracking-[0.02em] text-player-ink-muted">
          {WATCH_COPY.controlBar.speed.label}
          {/* "Normal" kept in its own node so it stays addressable by text. */}
          {playbackRate === 1.0 && (
            <>
              <span aria-hidden> · </span>
              <span>{WATCH_COPY.controlBar.speed.normal}</span>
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
          aria-label={WATCH_COPY.controlBar.speed.playbackAriaLabel}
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
              aria-label={`${WATCH_COPY.controlBar.speed.setToPrefix} ${preset}`}
              aria-pressed={isActive}
              onClick={() => {
                onPlaybackRateChange(preset);
                onClose();
              }}
              className={`cursor-pointer px-[3px] py-[5px] text-[12px] leading-none transition-colors ${
                isActive
                  ? "font-bold text-white"
                  : "font-medium text-player-ink-muted hover:text-white"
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
  isTouch,
  viewportNarrow,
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
  onMenuOpenChange,
  thumbnailFor,
  prefetchUrlsFor,
  onScrubbingChange,
  onPreviewActiveChange,
  chapters = [],
  currentChapterIndex = -1,
  onSeekToChapter,
  onPrevChapter,
  onNextChapter,
}: ControlBarProps): React.JSX.Element {
  // Variant switch for the panel surface (chapters/speed/settings), driven by
  // `?sheetVariant=v1|v2|v3` on the real /watch/[lessonId] route — read here
  // directly rather than threaded down from WatchShell/CoursePlayer/PlayerCore,
  // so the design exploration stays scoped to this file (and bottom-sheet.tsx,
  // which receives it as a plain prop below). Defaults to "v1" for absent or
  // invalid values. See panel-surface.ts for what each variant looks like.
  const sheetVariant = resolveSheetVariant(useSearchParams().get("sheetVariant"));

  // Readout-follows-the-drag: the Scrubber lifts its live drag value here so the
  // TimeReadout's left value tracks the drag (the floating bubble alone would
  // disagree with the stale bar readout and read as a bug). null = no scrub in
  // progress → TimeReadout falls back to the video-driven currentTime. The bar
  // re-renders per drag tick during a (bounded) gesture only; the WatermarkOverlay
  // is a sibling under CoursePlayer and is unaffected, and D6's no-4Hz-rerender
  // rule is about continuous playback, not gestures.
  const [scrubPreview, setScrubPreview] = useState<number | null>(null);
  // Speed panel open/closed state — local UI state only.
  const [speedOpen, setSpeedOpen] = useState(false);
  // Settings gear menu: which panel is showing. "root" is the top-level list;
  // "quality" / "shortcuts" are nested sub-panels. Speed was removed from the
  // gear menu (it now lives in the inline rich panel).
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [panel, setPanel] = useState<"root" | "quality" | "skip" | "shortcuts">(
    "root",
  );
  // Chapter list panel open/closed state — local UI state only.
  const [chaptersOpen, setChaptersOpen] = useState(false);

  // Keyboard shortcuts reference shown in the gear's shortcut panel. The skip
  // rows reflect the live interval so the card never drifts from real behaviour.
  const shortcuts: ReadonlyArray<{ keys: string; action: string }> = [
    { keys: "Space / K", action: WATCH_COPY.controlBar.shortcuts.playPause },
    {
      keys: "← / →",
      action: `${WATCH_COPY.controlBar.shortcuts.skipBackForwardPrefix} ${skipSeconds} ${WATCH_COPY.controlBar.secondsUnit}`,
    },
    { keys: "Shift + ← / →", action: WATCH_COPY.controlBar.shortcuts.prevNextChapter },
    {
      keys: "J / L",
      action: `${WATCH_COPY.controlBar.shortcuts.skipBackForwardPrefix} ${skipSeconds} ${WATCH_COPY.controlBar.secondsUnit}`,
    },
    { keys: "↑ / ↓", action: WATCH_COPY.controlBar.shortcuts.volumeUpDown },
    { keys: "M", action: WATCH_COPY.controlBar.shortcuts.muteUnmute },
    { keys: "F", action: WATCH_COPY.controlBar.shortcuts.fullscreen },
  ];

  const settingsWrapRef = useRef<HTMLDivElement>(null);
  const speedWrapRef = useRef<HTMLDivElement>(null);
  const chaptersWrapRef = useRef<HTMLDivElement>(null);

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
    currentQuality === -1 && activeHeight
      ? `${WATCH_COPY.controlBar.settings.auto} (${activeHeight}p)`
      : WATCH_COPY.controlBar.settings.auto;
  const currentQualityLabel =
    currentQuality === -1
      ? autoLabel
      : `${qualityLevels.find((l) => l.index === currentQuality)?.height ?? "?"}p`;

  // Chapter widget: resolve which chapter is active and its display title.
  const activeChapterIdx = currentChapterIndex >= 0 ? currentChapterIndex : 0;
  const activeChapterTitle = chapters[activeChapterIdx]?.title ?? "";

  // Convenience: close the whole gear menu and reset to the root panel.
  const closeSettings = () => {
    setSettingsOpen(false);
    setPanel("root");
  };

  // Gate: use BottomSheet on a touch device in windowed (non-fullscreen) mode AND
  // a narrow viewport (≤768px). Wide-touch devices (iPad landscape) get the
  // anchored popover so the sheet does not slide half off-screen.
  const useSheet = isTouch && !fullscreen.isFullscreen && viewportNarrow;

  // Notify parent when any menu (sheet OR popover) opens or closes. Keyed on the
  // derived boolean so it fires exactly on transitions, not on every render.
  const menuIsOpen = speedOpen || settingsOpen || chaptersOpen;
  useEffect(() => {
    onMenuOpenChange?.(menuIsOpen);
  }, [menuIsOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // When entering fullscreen, close any open panel so a windowed sheet doesn't
  // linger — or, worse, re-render as an in-frame popover once `useSheet` flips
  // false. Done as a render-phase adjustment (React's documented "adjust state
  // when a prop changes" pattern) rather than an effect, to avoid the
  // setState-in-effect cascading-render lint this file honours.
  const [wasFullscreen, setWasFullscreen] = useState(fullscreen.isFullscreen);
  if (fullscreen.isFullscreen !== wasFullscreen) {
    setWasFullscreen(fullscreen.isFullscreen);
    if (fullscreen.isFullscreen) {
      setSpeedOpen(false);
      setSettingsOpen(false);
      setChaptersOpen(false);
      setPanel("root");
    }
  }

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
    // On the sheet path the menu is PORTALLED to document.body, so it lives
    // outside settingsWrapRef — every tap inside it would read as "outside" and
    // close the sheet before a row's onClick can drill in. The BottomSheet owns
    // its own dismissal (scrim tap + Escape), so skip this listener entirely.
    if (useSheet) return;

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
  }, [settingsOpen, useSheet]);

  // Same outside-dismiss for the inline speed panel. Uses `pointerdown` for
  // consistency with the gear menu above.
  useEffect(() => {
    if (!speedOpen) return;
    // Same portal caveat as the gear menu above: the sheet self-dismisses, so
    // this document listener must NOT run on the sheet path (it would treat a
    // tap on the portalled slider/presets as an outside click and close it).
    if (useSheet) return;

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
  }, [speedOpen, useSheet]);

  // Same outside-dismiss for the chapter list panel. Uses `pointerdown` for
  // consistency with the gear and speed panels above.
  useEffect(() => {
    if (!chaptersOpen) return;
    // Sheet self-dismisses — skip document listener on the sheet path.
    if (useSheet) return;

    function onPointerDown(e: PointerEvent) {
      if (!chaptersWrapRef.current?.contains(e.target as Node)) {
        setChaptersOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setChaptersOpen(false);
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [chaptersOpen, useSheet]);

  // Shared icon-button styling — matches the mockup's .iconbtn exactly:
  // 38×38, 4px radius, bare icon that lights up to rgba(255,255,255,.12) on hover.
  const iconBtn =
    "flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded text-white transition-colors hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-40";

  // ---- Phone-player treatment (decisions D4–D8) -----------------------------
  // The "phone player" = a touch device whose PLAYER FRAME (not viewport) is
  // narrower than 480px. Measured via the container query `@max-[480px]/player:`
  // against `@container/player` on the frame in course-player.tsx. All three
  // fragments are EMPTY when !isTouch, so a narrow desktop window keeps the full
  // bar (no fallbacks there, and it fits to ~440px).
  //
  // phoneHide  — drop a low-value control (kept MOUNTED, CSS-hidden only, so the
  //              existing tests that query bar buttons keep passing — D6).
  // phoneBig   — grow a surviving icon button (settings/fullscreen) to 44px
  //              (D8 touch target).
  const phoneHide = isTouch ? " @max-[480px]/player:hidden" : "";
  const phoneBig = isTouch
    ? " @max-[480px]/player:h-11 @max-[480px]/player:w-11"
    : "";

  // Text-button styling — matches the mockup's .txtbtn (13px, 7px/9px padding).
  const txtBtn =
    "cursor-pointer rounded px-[9px] py-[7px] text-[13px] leading-none text-white transition-colors hover:bg-white/[0.12]";

  // Shared menu/panel surface — the container recipe for chapters/speed/
  // settings, resolved from the active `sheetVariant`. Single source of truth
  // in panel-surface.ts, shared with bottom-sheet.tsx's card className so the
  // popover and sheet paths can never drift apart again (they used to each
  // carry their own copy of this string).
  const menuPanel = panelSurfaceClassName(sheetVariant);
  // Structural single-divider element (root/shortcuts boundary, back-button/
  // list boundary). null on variants that express row separation another way
  // (v2's per-row hairline, v3's spacing-only) — callers render nothing then.
  const menuDivider = panelDividerClassName(sheetVariant);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex w-full flex-col gap-1.5 bg-gradient-to-t from-black/[0.78] via-black/40 to-transparent px-3 pb-2 pt-6">
      {/* ---- Row 1: full-width scrubber ---- */}
      <Scrubber videoRef={videoRef} onSeek={controls.seek} onScrubPause={controls.pause} onScrubResume={controls.play} onScrubPreview={setScrubPreview} onScrubbingChange={onScrubbingChange} onPreviewActiveChange={onPreviewActiveChange} disabled={!canPlay} isTouch={isTouch} thumbnailFor={thumbnailFor} prefetchUrlsFor={prefetchUrlsFor} chapters={chapters} />

      {/* ---- Row 2: transport + controls (40px tall, 6px gaps — per mockup) ----
          Transport order (decision D-UI): play · back-5s · forward-5s. */}
      <div className="flex h-10 w-full items-center gap-1.5">
        {/* ---- Play / Pause ---- */}
        <button
          type="button"
          aria-label={state.isPlaying ? WATCH_COPY.controlBar.pause : WATCH_COPY.controlBar.play}
          disabled={!canPlay}
          onClick={controls.togglePlay}
          className={`${iconBtn}${phoneHide}`}
        >
          {state.isPlaying ? <IconPause /> : <IconPlay />}
        </button>

        {/* ---- Back (configured interval) ---- */}
        <button
          type="button"
          aria-label={`${WATCH_COPY.controlBar.backPrefix} ${skipSeconds} ${WATCH_COPY.controlBar.secondsUnit}`}
          disabled={!canPlay}
          onClick={() => onSkip(-skipSeconds)}
          className={`${iconBtn}${phoneHide}`}
        >
          <IconBack5 />
        </button>

        {/* ---- Forward (configured interval) ---- */}
        <button
          type="button"
          aria-label={`${WATCH_COPY.controlBar.forwardPrefix} ${skipSeconds} ${WATCH_COPY.controlBar.secondsUnit}`}
          disabled={!canPlay}
          onClick={() => onSkip(skipSeconds)}
          className={`${iconBtn}${phoneHide}`}
        >
          <IconForward5 />
        </button>

        {/* ---- Volume: mute button + expanding slider ----
            The WHOLE control (mute + level slider) drops on the phone player —
            level and mute are the hardware's job there. phoneHide on the wrapper
            removes both at once (and avoids a leftover flex gap). Children stay
            MOUNTED, CSS-hidden only (D6).

            H3: iOS Safari silently ignores HTMLMediaElement.volume sets, so the
            graduated slider would mislead users into thinking it does something
            — mute (a real, working operation there) DOES still work, so only the
            slider is dropped on iOS; the mute button always renders.

            H2: on a non-iOS TOUCH device the slider was only ever revealed via
            group-hover/focus-visible, neither of which a coarse pointer without
            hover can ever trigger. isTouch drives an always-revealed variant
            instead, independent of hover/focus. */}
        <div className={`group/vol flex shrink-0 items-center${phoneHide}`}>
          <button
            type="button"
            aria-label={isMuted ? WATCH_COPY.controlBar.unmute : WATCH_COPY.controlBar.mute}
            onClick={controls.toggleMute}
            className={iconBtn}
          >
            <VolumeGlyph muted={state.muted} volume={state.volume} className={ICON_CLASS} />
          </button>
          {!isIOS() && (
            <input
              type="range"
              aria-label={WATCH_COPY.controlBar.volume}
              min={0}
              max={1}
              step={0.05}
              value={state.muted ? 0 : state.volume}
              onChange={(e) => controls.setVolume(Number(e.target.value))}
              className={
                isTouch
                  ? "mx-2 h-1 w-[60px] cursor-pointer accent-white opacity-100 transition-all duration-150"
                  : "h-1 w-0 cursor-pointer accent-white opacity-0 transition-all duration-150 group-hover/vol:mx-2 group-hover/vol:w-[60px] group-hover/vol:opacity-100 focus-visible:mx-2 focus-visible:w-[60px] focus-visible:opacity-100"
              }
            />
          )}
        </div>

        {/* ---- Time readout (inline, per mockup) ----
            Isolated subscriber leaf (D6): only this span re-renders at 4 Hz. */}
        <TimeReadout videoRef={videoRef} previewTime={scrubPreview} />

        {/* ---- Chapter widget: active chapter name + nav chevrons + list ----
            Hidden when chapters.length < 2 (including the default []).
            The ‹ title › chevrons render identically on desktop and touch.
            Like speed/settings, the wrapper is intentionally NOT `relative`:
            the list popover anchors to the full-width control-bar wrap. */}
        {chapters.length >= 2 && (
          <div className="shrink-0" ref={chaptersWrapRef}>
            {/* Previous-chapter chevron (never disabled — Q7) */}
            <button
              type="button"
              aria-label={WATCH_COPY.controlBar.chapters.previous}
              onClick={onPrevChapter}
              className={txtBtn}
            >
              ‹
            </button>
            {/* Title button — desktop and touch */}
            <button
              type="button"
              aria-label={WATCH_COPY.controlBar.chapters.triggerAriaLabel}
              aria-haspopup="true"
              aria-expanded={chaptersOpen}
              onClick={() => setChaptersOpen((prev) => !prev)}
              className={`${txtBtn} max-w-[12ch] truncate`}
            >
              {activeChapterTitle}
            </button>
            {/* Next-chapter chevron — disabled on the last chapter */}
            <button
              type="button"
              aria-label={WATCH_COPY.controlBar.chapters.next}
              onClick={onNextChapter}
              disabled={activeChapterIdx >= chapters.length - 1}
              className={`${txtBtn} disabled:cursor-not-allowed disabled:opacity-40`}
            >
              ›
            </button>
            {/* Chapter list: BottomSheet on touch+windowed, anchored popover otherwise.
                Mirrors the speed/settings dual path. */}
            {(() => {
              const chapterRows = chapters.map((ch, i) => (
                <button
                  key={ch.start}
                  type="button"
                  role="menuitemradio"
                  aria-checked={i === activeChapterIdx}
                  aria-label={`${WATCH_COPY.controlBar.chapters.goToPrefix}: ${ch.title}`}
                  onClick={() => {
                    onSeekToChapter?.(ch.start);
                    setChaptersOpen(false);
                  }}
                  className={panelRowClassName(sheetVariant, i === activeChapterIdx)}
                >
                  <span>{ch.title}</span>
                  <span className="text-player-ink-muted">{formatTime(ch.start)}</span>
                </button>
              ));

              return useSheet ? (
                <BottomSheet
                  open={chaptersOpen}
                  onClose={() => setChaptersOpen(false)}
                  title={WATCH_COPY.controlBar.chapters.triggerAriaLabel}
                  variant={sheetVariant}
                >
                  <div role="menu" className="p-1.5">
                    {chapterRows}
                  </div>
                </BottomSheet>
              ) : chaptersOpen ? (
                <div
                  role="menu"
                  className={`absolute bottom-[52px] left-0 ml-3 w-[min(280px,calc(100%-1.5rem))] overflow-hidden ${menuPanel} p-1.5`}
                >
                  {chapterRows}
                </div>
              ) : null;
            })()}
          </div>
        )}

        {/* ---- Spacer ---- */}
        <span className="ml-auto" />

        {/* ---- Speed pill + rich panel ----------------------------------------
            On a touch device in windowed mode (useSheet), the panel renders
            inside a BottomSheet portalled to document.body. In fullscreen or
            on non-touch, the existing anchored popover is used unchanged.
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
            aria-label={WATCH_COPY.controlBar.speed.label}
            aria-haspopup="true"
            aria-expanded={speedOpen}
            onClick={() => setSpeedOpen((prev) => !prev)}
            className={txtBtn}
          >
            {playbackRate}×
          </button>

          {/* Shared inner content extracted so it renders identically in both paths. */}
          {(() => {
            const speedInner = (
              <SpeedPanelContent
                playbackRate={playbackRate}
                onPlaybackRateChange={onPlaybackRateChange}
                onClose={() => setSpeedOpen(false)}
              />
            );
            return useSheet ? (
              <BottomSheet
                open={speedOpen}
                onClose={() => setSpeedOpen(false)}
                title={WATCH_COPY.controlBar.speed.playbackAriaLabel}
                variant={sheetVariant}
              >
                {speedInner}
              </BottomSheet>
            ) : (
              /* ---- Anchored popover (non-touch or fullscreen — decision D10) ----
                  Used when useSheet is false (non-touch device or fullscreen).
                  Anchored to the player's bottom-right corner (see wrapper note
                  above). mr-3 insets it to match the control bar's px-3 padding;
                  bottom-[52px] sits it just above the 40px control row + padding
                  (lower anchor + width-cap keep the ~116px-tall panel inside the
                  short `overflow-hidden` portrait frame). Width caps at 280px
                  but shrinks to the frame width minus 1.5rem on narrow players. */
              speedOpen ? (
                <div className={`absolute bottom-[52px] right-0 mr-3 w-[min(280px,calc(100%-1.5rem))] overflow-hidden ${menuPanel}`}>
                  {speedInner}
                </div>
              ) : null
            );
          })()}
        </div>

        {/* ---- Settings gear + nested menu (quality / shortcuts) ----
            Speed has been removed from this menu. Quality lives ONLY here.

            On a touch device in windowed mode (useSheet), the panels render
            inside a BottomSheet. On non-touch or fullscreen, the existing
            anchored popovers are used unchanged.

            Like the speed pill, this wrapper is intentionally NOT `relative`:
            the menu panels below anchor to the full-width control-bar wrapper
            instead, so `bottom-[52px] right-0 mr-3` pins them to the player's
            bottom-right corner — the same position as the speed popover.
            settingsWrapRef still wraps the gear + panels in the DOM, so the
            outside-click containment check is unaffected. */}
        <div className="shrink-0" ref={settingsWrapRef}>
          <button
            type="button"
            aria-label={WATCH_COPY.controlBar.settings.ariaLabel}
            aria-haspopup="true"
            aria-expanded={settingsOpen}
            onClick={() => {
              setSettingsOpen((prev) => !prev);
              setPanel("root");
            }}
            className={`${iconBtn}${phoneBig}`}
          >
            <IconSettings />
          </button>

          {(() => {
            // --------------- shared sub-panel content -------------------------

            // Root panel rows (shared between sheet AND popover — both need
            // every root row; see shortcutsRow below for the bug this fixes).
            const rootPanelRows = (
              <>
                {hasQuality && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setPanel("quality")}
                    className={panelRowClassName(sheetVariant, false)}
                  >
                    <span>{WATCH_COPY.controlBar.settings.quality}</span>
                    <span className="text-player-ink-muted">{currentQualityLabel} ›</span>
                  </button>
                )}
                {/* Skip interval — always available (no manifest dependency). */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setPanel("skip")}
                  className={panelRowClassName(sheetVariant, false)}
                >
                  <span>{WATCH_COPY.controlBar.settings.skip}</span>
                  <span className="text-player-ink-muted">
                    {skipSeconds} {WATCH_COPY.controlBar.secondsUnit} ›
                  </span>
                </button>
              </>
            );

            // The separator + "Keyboard shortcuts" row. Previously this only
            // ever got appended on the popover branch below, so a touch user
            // on a narrow viewport (the BottomSheet path) had no way to reach
            // the shortcuts reference card at all — an accidental viewport-
            // driven feature loss, not an intentional cut. Now rendered in
            // BOTH the sheet's root panel and the popover's root panel.
            const shortcutsRow = (
              <>
                {menuDivider && <div className={menuDivider} />}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setPanel("shortcuts")}
                  className={panelRowClassName(sheetVariant, false)}
                >
                  <span>{WATCH_COPY.controlBar.settings.keyboardShortcuts}</span>
                  <span className="text-player-ink-muted">?</span>
                </button>
              </>
            );

            // Quality sub-panel inner content (shared).
            const qualityPanelInner = (
              <>
                <button
                  type="button"
                  onClick={() => setPanel("root")}
                  className="mb-1 flex w-full items-center gap-2 rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07] min-h-[44px]"
                >
                  <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path d="M15 6l-6 6 6 6" />
                  </svg>
                  <span>{WATCH_COPY.controlBar.settings.quality}</span>
                </button>
                {menuDivider && <div className={menuDivider} />}
                {qualitySorted.map((level) => (
                  <button
                    key={level.index}
                    type="button"
                    role="menuitemradio"
                    aria-checked={level.index === currentQuality}
                    aria-label={`${WATCH_COPY.controlBar.settings.setToPrefix} ${level.height}p`}
                    onClick={() => {
                      onQualityChange(level.index);
                      closeSettings();
                    }}
                    className={panelRowClassName(sheetVariant, level.index === currentQuality)}
                  >
                    <span>{level.height}p</span>
                    {level.index === currentQuality && <span aria-hidden>✓</span>}
                  </button>
                ))}
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={currentQuality === -1}
                  aria-label={WATCH_COPY.controlBar.settings.setToAuto}
                  onClick={() => {
                    onQualityChange(-1);
                    closeSettings();
                  }}
                  className={panelRowClassName(sheetVariant, currentQuality === -1)}
                >
                  <span>{autoLabel}</span>
                  {currentQuality === -1 && <span aria-hidden>✓</span>}
                </button>
              </>
            );

            // Skip sub-panel inner content (shared).
            const skipPanelInner = (
              <>
                <button
                  type="button"
                  onClick={() => setPanel("root")}
                  className="mb-1 flex w-full items-center gap-2 rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07] min-h-[44px]"
                >
                  <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path d="M15 6l-6 6 6 6" />
                  </svg>
                  <span>{WATCH_COPY.controlBar.settings.skip}</span>
                </button>
                {menuDivider && <div className={menuDivider} />}
                {SKIP_SECONDS_OPTIONS.map((seconds) => (
                  <button
                    key={seconds}
                    type="button"
                    role="menuitemradio"
                    aria-checked={seconds === skipSeconds}
                    aria-label={`${WATCH_COPY.controlBar.settings.setSkipToPrefix} ${seconds} ${WATCH_COPY.controlBar.secondsUnit}`}
                    onClick={() => {
                      onSkipSecondsChange(seconds);
                      closeSettings();
                    }}
                    className={panelRowClassName(sheetVariant, seconds === skipSeconds)}
                  >
                    <span>
                      {seconds} {WATCH_COPY.controlBar.secondsUnit}
                    </span>
                    {seconds === skipSeconds && <span aria-hidden>✓</span>}
                  </button>
                ))}
              </>
            );

            // Keyboard-shortcuts sub-panel inner content — reachable from
            // BOTH the sheet and popover root panels now (see shortcutsRow).
            const shortcutsPanelInner = (
              <>
                <button
                  type="button"
                  onClick={() => setPanel("root")}
                  className="mb-1 flex w-full items-center gap-2 rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07] min-h-[44px]"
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
                  <span>{WATCH_COPY.controlBar.settings.keyboardShortcuts}</span>
                </button>
                {menuDivider && <div className={menuDivider} />}
                <dl className="px-1 py-1">
                  {shortcuts.map((s) => (
                    <div
                      key={s.keys}
                      className="flex items-center justify-between px-2 py-1 text-[13px]"
                    >
                      <dt className="text-player-ink-muted">{s.action}</dt>
                      <dd className="rounded bg-player-border px-1.5 py-0.5 font-mono text-xs text-player-ink">
                        {s.keys}
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            );

            // --------------- branch: sheet vs popover -------------------------

            if (useSheet) {
              // On touch + windowed: all settings sub-panels go into ONE BottomSheet.
              // The sheet's children swap based on which `panel` is active.
              // Root now includes shortcutsRow — it used to be popover-only,
              // silently dropping the "Keyboard shortcuts" row for mobile.
              const settingsInner =
                panel === "quality" ? (
                  <div role="menu" className="p-1.5">{qualityPanelInner}</div>
                ) : panel === "skip" ? (
                  <div role="menu" className="p-1.5">{skipPanelInner}</div>
                ) : panel === "shortcuts" ? (
                  <div role="menu" className="p-1.5">{shortcutsPanelInner}</div>
                ) : (
                  <div role="menu" className="p-1.5">
                    {rootPanelRows}
                    {shortcutsRow}
                  </div>
                );

              return (
                <BottomSheet
                  open={settingsOpen}
                  onClose={closeSettings}
                  title={WATCH_COPY.controlBar.settings.ariaLabel}
                  variant={sheetVariant}
                >
                  {settingsInner}
                </BottomSheet>
              );
            }

            // Non-touch or fullscreen: existing anchored absolute popovers.
            return (
              <>
                {/* Root panel: rows that drill into sub-panels. */}
                {settingsOpen && panel === "root" && (
                  <div
                    role="menu"
                    className={`absolute bottom-[52px] right-0 mr-3 w-[min(232px,calc(100%-1.5rem))] overflow-hidden p-1.5 ${menuPanel}`}
                  >
                    {rootPanelRows}
                    {shortcutsRow}
                  </div>
                )}

                {/* Quality sub-panel: each rendition (lowest first) then Auto last. */}
                {settingsOpen && panel === "quality" && (
                  <div
                    role="menu"
                    className={`absolute bottom-[52px] right-0 mr-3 w-[min(232px,calc(100%-1.5rem))] overflow-hidden p-1.5 ${menuPanel}`}
                  >
                    {qualityPanelInner}
                  </div>
                )}

                {/* Skip-interval sub-panel: one radio row per SKIP_SECONDS_OPTIONS. */}
                {settingsOpen && panel === "skip" && (
                  <div
                    role="menu"
                    className={`absolute bottom-[52px] right-0 mr-3 w-[min(232px,calc(100%-1.5rem))] overflow-hidden p-1.5 ${menuPanel}`}
                  >
                    {skipPanelInner}
                  </div>
                )}

                {/* Keyboard shortcuts sub-panel. */}
                {settingsOpen && panel === "shortcuts" && (
                  <div className={`absolute bottom-[52px] right-0 mr-3 w-[min(16rem,calc(100%-1.5rem))] overflow-hidden p-1.5 ${menuPanel}`}>
                    {shortcutsPanelInner}
                  </div>
                )}
              </>
            );
          })()}
        </div>

        {/* ---- Fullscreen button ---- */}
        <button
          type="button"
          aria-label={
            fullscreen.isFullscreen
              ? WATCH_COPY.controlBar.exitFullscreen
              : WATCH_COPY.controlBar.enterFullscreen
          }
          onClick={fullscreen.toggle}
          className={`${iconBtn}${phoneBig}`}
        >
          {fullscreen.isFullscreen ? <IconExitFullscreen /> : <IconFullscreen />}
        </button>
      </div>
    </div>
  );
}
