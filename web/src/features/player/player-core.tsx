"use client";

// Lane D — PlayerCore: the keyed, per-lesson inner half of the CoursePlayer
// split (T1). Extracted from course-player.tsx so a stable outer FRAME
// (course-player.tsx) can own the fullscreen element + useFullscreen while
// this component holds ALL lesson-scoped state and remounts wholesale on
// key={lessonId} — the fullscreen container itself never unmounts on a
// lesson change.
//
// Composes:
//   - WatermarkOverlay (identity + drift) — when a `watermark` capability is injected
//   - <video> element
//   - the injected PlaybackSession (mint + attach — see playback-session.ts;
//     watch injects createWatchSession()'s ProtectionController heartbeat/lease,
//     authoring injects its own lean re-mint session)
//   - hls.js (dynamic-imported in a mount effect — browser-only, never SSR)
//   - savePosition (resume, debounced) — when a `progress` capability is injected
//   - usePlayerControls (media state + gated commands)
//   - ControlBar (presentational bottom bar)
//
// T3 — PlayerCore no longer hardcodes the watch flow. It is driven by an
// injected `session: PlaybackSession` (required) plus four optional
// capability bundles (`watermark` / `progress` / `endCard` / `capture`) — see
// playback-session.ts for the full DI contract. CoursePlayer (the watch
// FRAME) builds the watch defaults so its own public API is unchanged; a
// future authoring host builds its own session + `capture` instead.
//
// Fullscreen is NOT owned here — useFullscreen lives in the FRAME
// (course-player.tsx). This component receives isFullscreen /
// isPseudoFullscreen / toggleFullscreen / exitFullscreen as props and never
// calls useFullscreen itself.
//
// Fail-closed design (three independent layers, any one blocks play):
//   1. Overlay signals onError (missing identity) → watermarkReady stays false.
//   2. Overlay render throws → WatermarkErrorBoundary catches → watermarkReady=false.
//   3. Default: watermarkReady = false (never-signalled default).
//   canPlay = (watermark ? watermarkReady : true) && status === "ok"
//   (no `watermark` capability, e.g. authoring → the watermark term drops out
//   entirely rather than requiring a signal that will never come)
//
// hls.js is NEVER imported at module top level — it is browser-only and would
// break SSR/RSC. The import lives inside a mount useEffect.
//
// Bootstrap sequence:
//   Mount → session.mint(lessonId) → on ok:
//     seed tokenRef.current → createTokenLoaderConfig → new Hls({ loader }) →
//     hls.loadSource(hlsUrl) → hls.attachMedia(video) →
//     session.attach({ lessonId, video, tokenRef, setStatus, setFailMessage })
//   On failure: render result.message in the terminal overlay + keep overlay
//   over static poster. PlayerCore's OWN HLS-layer failures (unsupported
//   browser, fatal network/media) map to the same terminal message state via
//   BOOTSTRAP_MESSAGES.
//
// Resume: on loadedmetadata → seek to progress.initialPositionSeconds (if a
// `progress` capability is present, > 0, and not near end). No `progress` →
// always opens at 0, and flushSavePosition/handleEnded never write.
// Position save: debounced 10 s during play + flush on pagehide / visibility=hidden.
// Speed: ephemeral pill-and-popover speed control in the ControlBar.
//
// Z-order layers (decision D3) — all rendered inside this component's root:
//   z-0  video (base)
//   z-10 WatermarkOverlay (rendered whenever `watermark` is injected — ALWAYS true
//        for watch, E2E contract; never for authoring)
//   z-20 ControlBar wrapper (auto-hidden; opacity/pointer-events transition) +
//        the Add-chapter button (rendered whenever `capture` is injected)
//   z-30 terminal overlay / reconnecting banner / spinner / pseudo-fs exit button
//   (the z-50 pseudo-fullscreen container class itself is applied by the FRAME)

import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";

import { WatermarkOverlay } from "./watermark-overlay";
import { WatchBudgetChip } from "@/features/video-protect/watch-budget-chip";
import { CenterControls } from "./center-controls";
import { SeekFlash, SEEK_FLASH_DURATION_MS, type SeekFlashState } from "./seek-flash";
import { VolumeFlash, VOLUME_FLASH_DURATION_MS, type VolumeFlashState } from "./volume-flash";
import {
  ControlBar,
  SKIP_SECONDS_OPTIONS,
  DEFAULT_SKIP_SECONDS,
  type QualityLevel,
} from "./control-bar";
import { usePlayerControls } from "./use-player-controls";
import type { UseFullscreenResult } from "./use-fullscreen";
import { useWakeLock } from "./use-wake-lock";
import { savePosition } from "./save-position";
import { nextFailureCount, chipVisible } from "./save-failure-core";
import { isIOS } from "@/shared/utils/is-ios";
import { type TokenValue, appendToken } from "@/features/video-protect/token-ref";
import { createTokenLoaderConfig } from "@/features/video-protect/hls-loader";
import { useThumbnailTrack, useThumbnailPrefetch } from "./use-thumbnail-track";
import { sheetUrlForTime } from "./thumbnail-frame";
import { shouldPrefetchThumbnails } from "./should-prefetch-thumbnails";
import { readConnection } from "./read-connection";
import {
  type Chapter,
  normalizeChapters,
  chapterIndexAt,
} from "./chapters";
import { BOOTSTRAP_MESSAGES, type BootstrapFailReason } from "./watch-session";
import type {
  PlaybackSession,
  SessionStatus,
  WatermarkCapability,
  ProgressCapability,
  EndCardCapability,
  CaptureCapability,
  PlayheadHandle,
} from "./playback-session";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PlayerCoreProps {
  lessonId: string;
  /**
   * T3 — the injected playback strategy (frozen DI contract, see
   * playback-session.ts). Watch's CoursePlayer default-injects
   * `createWatchSession()`; authoring injects its own admin session. Required
   * — PlayerCore no longer hardcodes the mint+protection-controller bootstrap
   * itself, it just drives whatever session it is handed.
   */
  session: PlaybackSession;
  /**
   * T3 — watch identity for the WatermarkOverlay. Present → overlay renders
   * and the gate requires `watermarkReady`. Absent (authoring) → no overlay,
   * gate drops the watermark term.
   */
  watermark?: WatermarkCapability;
  /**
   * T3 — progress persistence. Present (watch) → resume to
   * initialPositionSeconds + debounced save + completion write + onCommit.
   * Absent (authoring) → open at 0, NEVER write.
   */
  progress?: ProgressCapability;
  /**
   * T3 — end-of-video behavior. Present (watch) → end card + next-lesson
   * navigation. Absent (authoring) → video sits paused on `ended`, no card.
   */
  endCard?: EndCardCapability;
  /**
   * T3 — chapter-capture (authoring only). Present → renders the Add Chapter
   * button and enables the authoring-only `C` capture hotkey. Absent (watch)
   * → neither exists, so watch can't inherit the hotkey.
   */
  capture?: CaptureCapability;
  /**
   * YouTube-style chapter markers. Optional; omitting or passing fewer than 2
   * usable chapters disables all chapter UI (segment rail, widget, nav).
   */
  chapters?: Chapter[];
  /**
   * Lesson title shown as a top-of-frame overlay inside the player
   * (YouTube-style). Rides the same `barVisible` auto-hide signal as the
   * control bar. Omit/empty → no overlay. Non-interactive (label only).
   */
  title?: string;
  /**
   * F12: where the terminal "Back to course" button navigates. Watch supplies
   * `/courses/${courseSlug}`; defaults to "/courses" when absent (authoring has
   * no terminal-return concept).
   */
  backHref?: string;
  // --- Fullscreen, owned by the FRAME (course-player.tsx) and passed down ---
  /** Mirrors the frame's useFullscreen().isFullscreen. */
  isFullscreen: boolean;
  /** Mirrors the frame's `fullscreen.mode === "pseudo" && fullscreen.isFullscreen`. */
  isPseudoFullscreen: boolean;
  /** Mirrors the frame's useFullscreen().toggle. */
  toggleFullscreen: () => void;
  /** Mirrors the frame's useFullscreen().exit. */
  exitFullscreen: () => void;
  /**
   * T3 — emits a clean imperative PlayheadHandle over the underlying <video>
   * once it is available, so a host (the authoring panel) can drive playback
   * without reaching in with `querySelector`. Called on mount and whenever
   * the handle's dependencies change; the handle itself is referentially
   * stable across renders that don't change those dependencies.
   */
  onPlayheadReady?: (handle: PlayheadHandle) => void;
  /**
   * T2 — when `true`, attempt a single best-effort `controls.play()` the
   * moment the gate opens (watermarkReady && status==="ok") after bootstrap.
   * `undefined` preserves this component's pre-T2 behavior exactly (no
   * forced play attempt — the viewer presses play). `false` explicitly
   * suppresses it (used for popstate/back-forward restore: paused at the
   * saved position, design decision 6) — behaviorally identical to
   * `undefined` today, but named so callers can be explicit about intent.
   * Never defeats the browser's autoplay policy: usePlayerControls' play()
   * already swallows a rejected AbortError silently, so a blocked attempt is
   * a silent no-op, not a crash.
   */
  autoPlay?: boolean;
}

// BootstrapFailReason + BOOTSTRAP_MESSAGES moved to watch-session.ts (T2) — the
// watch session's mint() owns 5 of the 6 reasons; "unsupported" is detected
// here (Hls.isSupported()) and still reuses the same message table. T3: every
// mint failure reason now arrives as a pre-mapped `message` string on the
// session's MintResult, so PlayerCore itself no longer maps reasons at all —
// it only maps its OWN HLS-layer failures (unsupported / fatal network/media).

// Status messages during playback (non-bootstrap).
const STATUS_TERMINAL_MESSAGES: Partial<Record<SessionStatus, string>> = {
  loggedout: "You've been logged out",
  capped: "You've used up your watch time",
  ended: "Your access has ended",
  // A4: another device claimed the single-playhead lease. The session itself
  // stays valid (no logout) — this is purely a playback-layer takeover.
  takenover: "Playback was taken over on another device",
};

// F13/Q5: an optional secondary help line shown beneath the main terminal
// message, for statuses whose next step isn't self-evident from the headline
// alone. Display + copy only — no "extend"/one-click lever exists (or is
// planned) here; a capped student's only path today is contacting their
// tutor out-of-band.
const STATUS_TERMINAL_HELP: Partial<Record<SessionStatus, string>> = {
  capped:
    "You've reached the watch-time limit for this course. Contact your tutor if you need more time.",
};

// F12: every terminal reason the player can land on, spanning BOTH sources —
// bootstrap/HLS failures (BootstrapFailReason) and playback status
// (loggedout/capped/ended/takenover). One union → one action map (below), so
// no terminal state can be a dead end again.
type TerminalReason = BootstrapFailReason | "ended" | "takenover";

type TerminalAction = { label: string; kind: "signin" | "back" };

// The single view-layer policy. loggedout → re-auth (closed-app model: bare
// /login, NO returnTo). Everything else → back to the course.
const TERMINAL_ACTIONS: Record<TerminalReason, TerminalAction> = {
  loggedout: { label: "Sign in again", kind: "signin" },
  capped: { label: "Back to course", kind: "back" },
  expired: { label: "Back to course", kind: "back" },
  none: { label: "Back to course", kind: "back" },
  misconfigured: { label: "Back to course", kind: "back" },
  unsupported: { label: "Back to course", kind: "back" },
  ended: { label: "Back to course", kind: "back" },
  takenover: { label: "Back to course", kind: "back" },
};

// Fallback when a terminal overlay shows but no reason is known (a runtime
// setFailMessage after a successful bootstrap): default to "back".
const DEFAULT_TERMINAL_ACTION: TerminalAction = { label: "Back to course", kind: "back" };

// Standard rendition ladder Bunny encodes, as (vertical height, horizontal
// width) pairs. Bunny's manifest reports the *width* in the field hls.js
// surfaces as `level.height` (e.g. 1920 for a 1080p rendition), so the manual
// Quality chooser would otherwise read "1920p / 1280p / …" instead of the
// canonical "1080p / 720p / …". normalizeHeight() snaps whatever dimension the
// manifest reports — width or height — to the canonical vertical resolution.
const STANDARD_RESOLUTIONS: ReadonlyArray<{ height: number; width: number }> = [
  { height: 240, width: 352 },
  { height: 360, width: 640 },
  { height: 480, width: 854 },
  { height: 720, width: 1280 },
  { height: 1080, width: 1920 },
  { height: 1440, width: 2560 },
  { height: 2160, width: 3840 },
];

/**
 * Map a reported rendition dimension (which may be either the height or the
 * width depending on how the manifest labels it) to its canonical vertical
 * resolution, by snapping to the nearest standard ladder entry. Returns the
 * input unchanged if nothing is reasonably close (non-standard encodings).
 */
function normalizeHeight(reported: number): number {
  if (!reported) return reported;
  let best = STANDARD_RESOLUTIONS[0];
  let bestDelta = Infinity;
  for (const res of STANDARD_RESOLUTIONS) {
    const delta = Math.min(
      Math.abs(reported - res.height),
      Math.abs(reported - res.width),
    );
    if (delta < bestDelta) {
      bestDelta = delta;
      best = res;
    }
  }
  return best.height;
}

// ---------------------------------------------------------------------------
// WatermarkErrorBoundary — catches overlay render throws (fail-closed layer 2)
// ---------------------------------------------------------------------------

interface WatermarkBoundaryProps {
  onError: () => void;
  children: ReactNode;
}

interface WatermarkBoundaryState {
  hasError: boolean;
}

class WatermarkErrorBoundary extends Component<
  WatermarkBoundaryProps,
  WatermarkBoundaryState
> {
  constructor(props: WatermarkBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): WatermarkBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(0,0,0,0.6)",
            color: "#fff",
            fontSize: "0.875rem",
          }}
        >
          Watermark unavailable
        </div>
      );
    }
    return this.props.children;
  }
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SAVE_DEBOUNCE_MS = 10_000;
/** Hide controls 2.5 s after last pointer activity (while playing). */
const CONTROLS_HIDE_DELAY_MS = 2500;
/**
 * Fix 2 — how long the "Tap to unmute" chip stays up after a forced-muted
 * autoplay before it auto-clears (mirrors the volume-flash/seek-flash
 * auto-clearing chip pattern).
 */
const UNMUTE_CHIP_DURATION_MS = 5000;
/**
 * Seek-backwards threshold (seconds): Shift+← or the ‹ button within this
 * many seconds of the current chapter's start jumps to the PREVIOUS chapter;
 * otherwise the current chapter is restarted (YouTube double-back, Q7).
 */
const PREV_CHAPTER_RESTART_THRESHOLD = 3;

/**
 * Playback-rate persistence (decision: persist to localStorage so a chosen
 * speed follows the user across lessons / reloads on this device). The bounds
 * mirror the ControlBar's slider (0.25×–3.0×); a stored value outside them, or
 * any non-numeric junk, is ignored and we fall back to the 1.0× default.
 */
const PLAYBACK_RATE_STORAGE_KEY = "player:playbackRate";
const PLAYBACK_RATE_MIN = 0.25;
const PLAYBACK_RATE_MAX = 3.0;
const DEFAULT_PLAYBACK_RATE = 1.0;

// ---------------------------------------------------------------------------
// Playback-rate store (localStorage-backed, read via useSyncExternalStore)
//
// We read the persisted rate with useSyncExternalStore rather than hydrating in
// a mount effect. Two payoffs:
//   • SSR-safe: getServerSnapshot returns the default, and React applies the
//     client value after hydration WITHOUT a mismatch warning (the documented
//     behaviour of useSyncExternalStore) — and with no 1×→1.5× flash.
//   • Lint-clean: no synchronous setState inside an effect body
//     (react-hooks/set-state-in-effect), which this file otherwise avoids.
// ---------------------------------------------------------------------------

const rateListeners = new Set<() => void>();

/** Read + validate the stored rate (client only). Falls back to the default. */
function getPlaybackRateSnapshot(): number {
  try {
    const stored = window.localStorage.getItem(PLAYBACK_RATE_STORAGE_KEY);
    if (stored !== null) {
      const rate = Number(stored);
      if (
        Number.isFinite(rate) &&
        rate >= PLAYBACK_RATE_MIN &&
        rate <= PLAYBACK_RATE_MAX
      ) {
        return rate;
      }
    }
  } catch {
    // localStorage unavailable (private mode / disabled) — use the default.
  }
  return DEFAULT_PLAYBACK_RATE;
}

/** Server render always sees the default (no localStorage on the server). */
function getPlaybackRateServerSnapshot(): number {
  return DEFAULT_PLAYBACK_RATE;
}

/** Subscribe to rate changes — our own writes plus cross-tab storage events. */
function subscribePlaybackRate(onChange: () => void): () => void {
  rateListeners.add(onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === PLAYBACK_RATE_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    rateListeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Persist a new rate and notify subscribers in this tab. */
function writePlaybackRate(rate: number): void {
  try {
    window.localStorage.setItem(PLAYBACK_RATE_STORAGE_KEY, String(rate));
  } catch {
    // Ignore persistence failures — the in-memory rate still applies below.
  }
  rateListeners.forEach((cb) => cb());
}

// ---------------------------------------------------------------------------
// Skip-interval store (localStorage-backed, read via useSyncExternalStore)
//
// The seconds a ±skip seeks by — applied to EVERY relative-seek source
// (keyboard ←/→ + J/L, the control-bar Back/Forward buttons, and the touch edge
// double-tap). Modelled exactly on the playback-rate store above: SSR-safe
// (getServerSnapshot returns the default), no setState-in-effect, and cross-tab
// sync via the `storage` event. A stored value outside SKIP_SECONDS_OPTIONS, or
// any non-numeric junk, is ignored and falls back to DEFAULT_SKIP_SECONDS.
// ---------------------------------------------------------------------------

const SKIP_SECONDS_STORAGE_KEY = "player:skipSeconds";

const skipListeners = new Set<() => void>();

/** Read + validate the stored interval (client only). Falls back to the default. */
function getSkipSecondsSnapshot(): number {
  try {
    const stored = window.localStorage.getItem(SKIP_SECONDS_STORAGE_KEY);
    if (stored !== null) {
      const seconds = Number(stored);
      if (
        Number.isFinite(seconds) &&
        (SKIP_SECONDS_OPTIONS as readonly number[]).includes(seconds)
      ) {
        return seconds;
      }
    }
  } catch {
    // localStorage unavailable (private mode / disabled) — use the default.
  }
  return DEFAULT_SKIP_SECONDS;
}

/** Server render always sees the default (no localStorage on the server). */
function getSkipSecondsServerSnapshot(): number {
  return DEFAULT_SKIP_SECONDS;
}

/** Subscribe to interval changes — our own writes plus cross-tab storage events. */
function subscribeSkipSeconds(onChange: () => void): () => void {
  skipListeners.add(onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SKIP_SECONDS_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    skipListeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Persist a new interval and notify subscribers in this tab. */
function writeSkipSeconds(seconds: number): void {
  try {
    window.localStorage.setItem(SKIP_SECONDS_STORAGE_KEY, String(seconds));
  } catch {
    // Ignore persistence failures — the in-memory value still applies.
  }
  skipListeners.forEach((cb) => cb());
}

// ---------------------------------------------------------------------------
// Coarse-pointer (touch) store, read via useSyncExternalStore.
//
// `(pointer: coarse)` is true on touch-primary devices (phones/tablets, and
// Chrome DevTools Device Mode). It selects the touch gesture model in
// CenterControls: body taps toggle the chrome and a centre ⏸ button appears
// while playing. We read it the same SSR-safe way as the playback rate —
// getServerSnapshot returns false — so there's no setState-in-effect and no
// hydration mismatch. matchMedia(...).matches returns a stable boolean, so
// getSnapshot is safe to call on every render.
// ---------------------------------------------------------------------------

const COARSE_POINTER_QUERY = "(pointer: coarse)";

function getCoarsePointerSnapshot(): boolean {
  return window.matchMedia(COARSE_POINTER_QUERY).matches;
}

function getCoarsePointerServerSnapshot(): boolean {
  return false;
}

function subscribeCoarsePointer(onChange: () => void): () => void {
  const mq = window.matchMedia(COARSE_POINTER_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

// ---------------------------------------------------------------------------
// Viewport-narrow store, read via useSyncExternalStore.
//
// `(max-width: 768px)` is true on phone-sized viewports. Combined with the
// coarse-pointer flag, this gates the BottomSheet path in ControlBar: narrow
// touch → sheet; wide touch (iPad landscape) → anchored popover. We read it
// the same SSR-safe way as the coarse-pointer store so there's no
// setState-in-effect and no hydration mismatch.
// ---------------------------------------------------------------------------

const VIEWPORT_NARROW_QUERY = "(max-width: 640px)";

function getViewportNarrowSnapshot(): boolean {
  return window.matchMedia(VIEWPORT_NARROW_QUERY).matches;
}

function getViewportNarrowServerSnapshot(): boolean {
  return false;
}

function subscribeViewportNarrow(onChange: () => void): () => void {
  const mq = window.matchMedia(VIEWPORT_NARROW_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

// ---------------------------------------------------------------------------
// PlayerCore
// ---------------------------------------------------------------------------

export function PlayerCore({
  lessonId,
  session,
  watermark,
  progress,
  endCard,
  capture,
  chapters,
  title,
  backHref = "/courses",
  isFullscreen,
  isPseudoFullscreen,
  toggleFullscreen,
  exitFullscreen,
  onPlayheadReady,
  autoPlay,
}: PlayerCoreProps) {
  // A4: navigate away from the takenover terminal dialog's OK button.
  const router = useRouter();

  // --- Fail-closed state ---
  const [watermarkReady, setWatermarkReady] = useState(false);
  const [status, setStatus] = useState<SessionStatus>("idle");

  // F13/Q4 — watch-time budget remaining (seconds), pushed by the session's
  // heartbeat via SessionAttachContext.setRemaining. null = uncapped/unknown
  // (no session has reported yet, or the session has no cap). Feeds the quiet
  // WatchBudgetChip only — display-only, never gates canPlay.
  const [remaining, setRemaining] = useState<number | null>(null);

  // F21 — consecutive tracked (in-play) save-position write errors. Only the
  // throttled active-playback save updates this; the lifecycle flush
  // (pagehide/visibilitychange/unmount) and the end-of-video completion
  // write are fire-and-forget and never touch it (see flushSavePosition's
  // `track` param below). Feeds the quiet save-failure chip.
  const [saveFailureCount, setSaveFailureCount] = useState(0);

  // Derived gate: watermark term only applies when a watermark capability is
  // injected (watch). Authoring has no watermark, so the gate drops that term
  // entirely rather than requiring a signal that will never come.
  const canPlay = (watermark ? watermarkReady : true) && status === "ok";

  // T3 — end-card capability convenience aliases (used throughout render).
  const nextLessonId = endCard?.nextLessonId;

  // --- Bootstrap / terminal state ---
  // T3: a single message string fed by BOTH the session's mint() failure
  // (result.message, already user-facing) AND PlayerCore's own HLS-layer
  // failures (unsupported browser, fatal network/media — mapped via
  // BOOTSTRAP_MESSAGES below). Replaces the old bootstrapFailReason enum.
  const [terminalMessage, setTerminalMessage] = useState<string | null>(null);

  // F12: the bootstrap/HLS failure reason stored ALONGSIDE terminalMessage so
  // the terminal overlay can pick an exit action. Null for status-driven
  // terminals (the status IS the reason) and for runtime setFailMessage.
  const [terminalReason, setTerminalReason] = useState<BootstrapFailReason | null>(null);

  // D6: true while a fatal-NETWORK retry is in flight — reuses the reconnecting banner.
  const [hlsRecovering, setHlsRecovering] = useState(false);

  // Tracks whether any menu overlay (sheet or popover) is open. When true the
  // control bar is force-pinned visible so the overlay has a visible host.
  const [menuOpen, setMenuOpen] = useState(false);

  // True while the user is actively dragging the scrubber. Lifted out of the
  // Scrubber (via ControlBar → onScrubbingChange) because the center ▶ button
  // lives in <CenterControls>, a SIBLING of <ControlBar>. Pause-on-scrub flips
  // the play mirror to paused mid-drag, so without this the center play button
  // would pop up over the thumbnail preview; CenterControls gates on it
  // (showPlayButton = !isPlaying && !scrubbing). The Scrubber holds it true
  // through the resume so the button never flashes on release.
  const [scrubbing, setScrubbing] = useState(false);

  // True while the Scrubber's seek-preview card (timestamp bubble + optional
  // thumbnail) is on screen — on desktop hover OR drag. Distinct from
  // `scrubbing`, which only tracks an active drag. Authoring uses it to hide the
  // Add-chapter button so the floating preview card is never covered.
  const [previewActive, setPreviewActive] = useState(false);

  // Published once the mint bootstrap seeds the HLS URL (inside the bootstrap
  // async function, guarded by !cancelled). useThumbnailTrack reads this to
  // know when to fire the VTT fetch. Starts null so the hook is a no-op on
  // the initial render and during any bootstrap failure path.
  const [hlsUrl, setHlsUrl] = useState<string | null>(null);

  // --- Speed state ---
  // playbackRate is sourced from the localStorage-backed store (above) so a
  // chosen speed persists across lessons/reloads. setPlaybackRate writes through
  // to localStorage and notifies subscribers, which re-renders with the new rate.
  const playbackRate = useSyncExternalStore(
    subscribePlaybackRate,
    getPlaybackRateSnapshot,
    getPlaybackRateServerSnapshot,
  );
  const setPlaybackRate = useCallback((rate: number) => {
    writePlaybackRate(rate);
  }, []);

  // --- Skip-interval state ---
  // The seconds every relative seek moves by, sourced from the localStorage-
  // backed store (above) so the chosen interval persists across lessons/reloads.
  const skipSeconds = useSyncExternalStore(
    subscribeSkipSeconds,
    getSkipSecondsSnapshot,
    getSkipSecondsServerSnapshot,
  );
  const setSkipSeconds = useCallback((seconds: number) => {
    writeSkipSeconds(seconds);
  }, []);

  // Touch-primary device? Selects CenterControls' touch gesture model.
  const isTouch = useSyncExternalStore(
    subscribeCoarsePointer,
    getCoarsePointerSnapshot,
    getCoarsePointerServerSnapshot,
  );

  // Narrow viewport? (max-width: 768px) Gates BottomSheet path in ControlBar:
  // narrow touch → sheet; wide touch (iPad landscape) → anchored popover.
  const viewportNarrow = useSyncExternalStore(
    subscribeViewportNarrow,
    getViewportNarrowSnapshot,
    getViewportNarrowServerSnapshot,
  );

  // --- Quality state (D-UI quality) ---
  // levels come from the HLS manifest; currentQuality is the user's selection
  // (-1 = Auto/ABR). The live Hls instance is held in a ref so onQualityChange
  // can drive hls.currentLevel without re-running the bootstrap effect.
  const [qualityLevels, setQualityLevels] = useState<QualityLevel[]>([]);
  const [currentQuality, setCurrentQuality] = useState<number>(-1);
  // The level ABR is actually playing (from LEVEL_SWITCHED). -1 until the first
  // switch. Only used to annotate the Auto row as "Auto (1080p)".
  const [activeQuality, setActiveQuality] = useState<number>(-1);
  // D3: nextLevel added — manual picks use nextLevel (no buffer flush).
  const hlsRef = useRef<{ currentLevel: number; nextLevel: number } | null>(null);
  // A4: a SEPARATE ref holding the destroyable HLS handle (hlsRef above is
  // narrowed to only currentLevel/nextLevel for the quality control, so it
  // can't call .destroy()). The takenover effect below uses this ref to tear
  // hls.js down without keeping playing audio behind the terminal dialog.
  const hlsInstanceRef = useRef<{ destroy: () => void } | null>(null);
  // Guards against double-destroy: the takenover effect and the bootstrap
  // effect's own cleanup can both reach for the same instance. Reset to false
  // whenever a new Hls instance is created; flipped true by whichever effect
  // destroys it first.
  const hlsDestroyedRef = useRef(false);

  // --- Auto-hide controls ---
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // D6: retry-counter refs for the fatal-error recovery ladder.
  // Reset on successful segment/level load; caps prevent infinite retry loops.
  const hlsNetRetriesRef = useRef(0);
  const hlsMediaRetriesRef = useRef(0);

  // --- Refs ---
  const videoRef = useRef<HTMLVideoElement>(null);
  // Track save-position debounce timer.
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set true once the video fires its DOM `ended` event. Distinct from the
  // ProtectionStatus "ended" (access ended). Blocks post-completion saves so the
  // reset-to-0 write is not clobbered by a trailing throttled/pagehide save.
  const endedRef = useRef(false);
  const [videoEnded, setVideoEnded] = useState(false);
  // T7/R3 — continuously-updated snapshot of the last known playback position,
  // kept in sync on every timeupdate. React detaches DOM refs (videoRef.current
  // = null) during the mutation phase of a commit, which completes BEFORE
  // passive-effect (useEffect) cleanups run. So when this component unmounts
  // via a key={lessonId} swap, the unmount-flush effect below runs AFTER
  // videoRef.current is already null and can no longer read currentTime off
  // the live element. This ref is the fallback source flushSavePosition uses
  // when the video node is gone. Fresh per mount (PlayerCore is keyed on
  // lessonId), so it naturally starts at { 0, null } for each new lesson —
  // no cross-lesson leakage.
  const lastPositionRef = useRef<{ currentTime: number; duration: number | null }>({
    currentTime: 0,
    duration: null,
  });
  // Live mirror of the control bar's computed visibility. Read by CenterControls
  // at pointerdown (before the activity handler reveals the bar) for the touch
  // reveal-first rule. Assigned during render below, just after barVisible.
  const barVisibleRef = useRef(false);
  // Touch reveal-tap swallow: set to true on the pointerdown that reveals a
  // hidden bar on a touch device. The onClickCapture on control-bar-wrap clears
  // it after stopping the first click, so the NEXT tap acts normally.
  const swallowRevealClickRef = useRef(false);
  // Edge-seek reveal suppression: while CenterControls is running a touch
  // edge-seek burst it sets this true (via onRevealSuppressChange) so the
  // container's reveal-on-pointer-activity does NOT pop the control bar up mid-
  // burst. Reset to false when the gesture disarms or a centre tap lands.
  const suppressEdgeRevealRef = useRef(false);

  // Stable token cell, created once per mount (refs persist across re-renders).
  // `.current` is null until the mint bootstrap seeds it; the protection
  // controller rotates it in place on every heartbeat.
  //
  // `useRef<TokenValue | null>` is structurally identical to `TokenRef`
  // ({ current: TokenValue | null }), so the ref object itself satisfies the
  // TokenRef interface and can be passed directly to the HLS loader config,
  // the protection controller, and useThumbnailTrack. No wrapper object and
  // no `.current` read during render — only reads inside effects/handlers.
  // (Handoff D-subtask-4: "lift tokenRef to a useRef".)
  const tokenRef = useRef<TokenValue | null>(null);

  // Long-lived, seek-scoped thumbnail token cell (D1/D2). Minted once at /mint
  // with a ~6h TTL and never rotated, so sprite-sheet URLs stay stable and the
  // browser HTTP cache can key on them. `thumbTokenReady` flips true only once
  // the mint response carries a thumb token; until then — and in the fail-soft
  // case where the server omits it — the thumbnail hooks read the live rotating
  // stream `tokenRef` instead (the old behavior).
  const thumbTokenRef = useRef<TokenValue | null>(null);
  const [thumbTokenReady, setThumbTokenReady] = useState(false);

  // ---------------------------------------------------------------------------
  // Real hooks — wire media state. Fullscreen is owned by the FRAME
  // (course-player.tsx) and arrives via props (isFullscreen / isPseudoFullscreen
  // / toggleFullscreen / exitFullscreen) — this component never calls
  // useFullscreen itself.
  // ---------------------------------------------------------------------------

  const { state, controls } = usePlayerControls(videoRef, { canPlay });

  // ---------------------------------------------------------------------------
  // T3 — PlayheadHandle: a clean imperative handle over the <video> element,
  // emitted to a host (the authoring panel, in T5/T6) so it can drive
  // playback without `querySelector`. readPlayhead/seek/play/pause reuse the
  // same videoRef/controls this component already drives itself, so the host
  // and PlayerCore's own UI never fight over two different sources of truth.
  // Re-emitted whenever `controls` or `onPlayheadReady` change identity; both
  // are otherwise stable across re-renders (controls is useMemo'd).
  // ---------------------------------------------------------------------------
  const playheadHandle = useMemo<PlayheadHandle>(
    () => ({
      readPlayhead: () => {
        const video = videoRef.current;
        if (!video) return null;
        return Math.floor(video.currentTime);
      },
      seek: (seconds: number) => controls.seek(seconds),
      play: () => controls.play(),
      pause: () => controls.pause(),
      isPaused: () => videoRef.current?.paused ?? true,
    }),
    [controls],
  );

  useEffect(() => {
    onPlayheadReady?.(playheadHandle);
  }, [onPlayheadReady, playheadHandle]);

  // ---------------------------------------------------------------------------
  // Fix 2 — two-stage best-effort autoplay (autoPlay === true only; see prop
  // doc). WatchShell now passes `true` on the very FIRST /watch load too (not
  // just rail/Continue swaps), so every fresh lesson attempts to start
  // playing itself.
  //
  // Fires at most once per mount (this component is remounted wholesale on a
  // lesson switch via the FRAME's key={lessonId}, so autoPlayAttemptedRef is
  // naturally fresh per lesson — no manual reset needed). `controls
  // .attemptAutoplay()` tries unmuted first; if the browser's autoplay policy
  // blocks it, it retries muted and resolves "muted" — we surface the
  // auto-clearing "Tap to unmute" chip in that case only. `cancelled` guards
  // the async continuation against a lesson switch (unmount) racing the
  // in-flight attempt.
  // ---------------------------------------------------------------------------
  const autoPlayAttemptedRef = useRef(false);
  const [showUnmuteChip, setShowUnmuteChip] = useState(false);
  const unmuteChipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const armUnmuteChipAutoClear = useCallback(() => {
    setShowUnmuteChip(true);
    if (unmuteChipTimerRef.current !== null) clearTimeout(unmuteChipTimerRef.current);
    unmuteChipTimerRef.current = setTimeout(() => {
      setShowUnmuteChip(false);
      unmuteChipTimerRef.current = null;
    }, UNMUTE_CHIP_DURATION_MS);
  }, []);

  useEffect(() => {
    if (autoPlay !== true) return;
    if (autoPlayAttemptedRef.current) return;
    if (!canPlay) return;
    autoPlayAttemptedRef.current = true;
    let cancelled = false;
    void controls.attemptAutoplay().then((result) => {
      if (cancelled) return;
      if (result === "muted") armUnmuteChipAutoClear();
    });
    return () => {
      cancelled = true;
    };
  }, [autoPlay, canPlay, controls, armUnmuteChipAutoClear]);

  // Tap-to-unmute: unmutes the element (toggleMute reads the live DOM
  // .muted, which attemptAutoplay's fallback set to true directly — correct
  // regardless of whether a volumechange event has re-synced React state
  // yet) and dismisses the chip immediately instead of waiting out the timer.
  const handleUnmuteChipClick = useCallback(() => {
    controls.toggleMute();
    setShowUnmuteChip(false);
    if (unmuteChipTimerRef.current !== null) {
      clearTimeout(unmuteChipTimerRef.current);
      unmuteChipTimerRef.current = null;
    }
  }, [controls]);

  // Clear a pending unmute-chip timer on unmount.
  useEffect(() => {
    return () => {
      if (unmuteChipTimerRef.current !== null) clearTimeout(unmuteChipTimerRef.current);
    };
  }, []);

  // Keep the screen awake while playing (Screen Wake Lock API; no-op where
  // unsupported, e.g. iOS Safari / non-secure contexts). The hook re-acquires
  // on tab re-focus, since the browser auto-releases the lock when the document
  // is hidden.
  useWakeLock(state.isPlaying);

  // ---------------------------------------------------------------------------
  // Chapter system — normalization + active-index tracking (Subtask C)
  // ---------------------------------------------------------------------------

  // Duration-aware chapter array. Returns [] until duration is known (Q8) and
  // whenever fewer than 2 usable chapters result (Q4/Q8 render-nothing threshold).
  // Recomputed only when the authored chapters prop or the resolved duration changes.
  const normalizedChapters = useMemo(
    () => normalizeChapters(chapters, state.duration),
    [chapters, state.duration],
  );

  // Index of the chapter spanning the current playhead. Updated INSIDE
  // handleTimeUpdate (not a 4 Hz effect) to honour react-hooks/set-state-in-effect.
  // -1 before the first timeupdate tick.
  const [currentChapterIndex, setCurrentChapterIndex] = useState(-1);

  // Pick the token cell the seek-preview thumbnails resolve against: the stable
  // seek-scoped thumb token when present, else the live stream token (fail-soft).
  const activeThumbnailTokenRef = thumbTokenReady ? thumbTokenRef : tokenRef;

  // Seek-preview thumbnails: compute a stable resolver from sprite-sheet
  // arithmetic once hlsUrl is known; no VTT fetch, no network request.
  // videoRef is passed so the resolver can read duration/videoWidth/videoHeight
  // lazily at call time. activeThumbnailTokenRef satisfies TokenRef structurally
  // ({ current: TokenValue | null }) and is passed without a .current read
  // so the ESLint react-hooks/refs rule is satisfied. The resolver is
  // passed down to <ControlBar> → <Scrubber> to show frame previews on hover.
  const thumbnailFor = useThumbnailTrack(hlsUrl, videoRef, activeThumbnailTokenRef);
  // Neighbor-sheet prefetch resolver: maps any playback time to the token-signed
  // URLs of the adjacent sprite sheets (sheet−1 and sheet+1). Passed down to
  // <ControlBar> → <Scrubber> → useHeldThumbnail so crossing a sheet boundary
  // is instant rather than showing a one-frame black flicker.
  const prefetchUrlsFor = useThumbnailPrefetch(hlsUrl, videoRef, activeThumbnailTokenRef);

  // ---------------------------------------------------------------------------
  // Seek flash: single choke point for every discrete relative seek.
  //
  // The "«N / N»" confirmation flash used to live inside CenterControls and so
  // only fired for the touch edge double-tap. It now flashes for EVERY seek
  // source — keyboard (←/→, j/l), the control-bar Back/Forward buttons, and the
  // touch double-tap — by routing all three through seekByWithFlash. The seek
  // magnitude (skipSeconds, configurable in the gear menu) flows through this one
  // path, so the flash glyph always matches the actual jump. Continuous
  // scrubber drags (controls.seek) deliberately bypass this: they have their own
  // live knob/fill feedback and would otherwise strobe.
  //
  // The flash is set here, inside an event handler (not an effect), so it never
  // trips the react-hooks/set-state-in-effect rule this file otherwise honours.
  // ---------------------------------------------------------------------------

  const [seekFlash, setSeekFlash] = useState<SeekFlashState | null>(null);
  const seekFlashKeyRef = useRef(0);
  const seekFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Desktop accumulation (parity with the touch edge-seek burst). Repeated
  // same-direction skips from the Back/Forward buttons or keyboard ←/→ make the
  // flash climb 5 / 10 / 15…, matching what the touch path already shows. The
  // touch path supplies its own running total via `displayTotal` and is left
  // untouched; these refs only drive the desktop (no-displayTotal) callers.
  //   seekAccumRef    — running magnitude shown in the flash.
  //   seekAccumDirRef — direction of the active run (−1 back, +1 forward, 0 none),
  //                     so an opposite-direction press restarts at one step.
  // The run resets whenever the flash fades (the clear timer below), so a press
  // after the splash is gone starts fresh at a single step.
  const seekAccumRef = useRef(0);
  const seekAccumDirRef = useRef<-1 | 0 | 1>(0);

  const seekByWithFlash = useCallback(
    (seconds: number, displayTotal?: number) => {
      controls.seekBy(seconds);
      // Gate closed → controls.seekBy is a no-op, so suppress the flash too.
      if (!canPlay) return;

      // Display magnitude. Touch bursts pass their own accumulated total. Desktop
      // callers (keyboard, ControlBar) omit it: accumulate here while a flash is
      // still on screen (seekFlashTimerRef pending) and the direction is unchanged
      // — read BEFORE the clearTimeout below so "still visible" reflects the
      // PREVIOUS press, not this one. A direction flip or a faded flash restarts
      // at one step.
      let shownSeconds: number;
      if (displayTotal !== undefined) {
        shownSeconds = displayTotal;
        // Keep the desktop accumulator out of the way of the touch path.
        seekAccumRef.current = 0;
        seekAccumDirRef.current = 0;
      } else {
        const dir = seconds < 0 ? -1 : 1;
        if (seekFlashTimerRef.current !== null && dir === seekAccumDirRef.current) {
          seekAccumRef.current += Math.abs(seconds);
        } else {
          seekAccumRef.current = Math.abs(seconds);
        }
        seekAccumDirRef.current = dir;
        shownSeconds = seekAccumRef.current;
      }

      seekFlashKeyRef.current += 1;
      setSeekFlash({
        dir: seconds < 0 ? "back" : "forward",
        seconds: shownSeconds,
        key: seekFlashKeyRef.current,
      });
      if (seekFlashTimerRef.current !== null) clearTimeout(seekFlashTimerRef.current);
      seekFlashTimerRef.current = setTimeout(() => {
        setSeekFlash(null);
        seekFlashTimerRef.current = null;
        // Run ended with the splash — next press starts fresh at one step.
        seekAccumRef.current = 0;
        seekAccumDirRef.current = 0;
      }, SEEK_FLASH_DURATION_MS);
    },
    [controls, canPlay],
  );

  // Clear a pending seek-flash timer on unmount.
  useEffect(() => {
    return () => {
      if (seekFlashTimerRef.current !== null) clearTimeout(seekFlashTimerRef.current);
    };
  }, []);

  // ---------------------------------------------------------------------------
  // Volume flash: top-centre "🔊 70%" HUD for keyboard volume/mute changes.
  //
  // Mirrors the seek-flash choke point: the keyboard shortcuts (↑/↓ volume, M
  // mute) route through changeVolumeWithFlash / toggleMuteWithFlash so every
  // keyboard volume change pulses the HUD. The control-bar slider deliberately
  // bypasses this (it has its own live thumb feedback and would strobe).
  //
  // We compute the post-change values here rather than reading state.volume,
  // which lags by one render (it only updates on the element's volumechange
  // event). The timer is re-armed on every change, so holding the key keeps the
  // HUD up and ticking instead of flickering.
  // ---------------------------------------------------------------------------

  const [volumeFlash, setVolumeFlash] = useState<VolumeFlashState | null>(null);
  const volumeFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashVolume = useCallback((next: VolumeFlashState) => {
    setVolumeFlash(next);
    if (volumeFlashTimerRef.current !== null) clearTimeout(volumeFlashTimerRef.current);
    volumeFlashTimerRef.current = setTimeout(() => {
      setVolumeFlash(null);
      volumeFlashTimerRef.current = null;
    }, VOLUME_FLASH_DURATION_MS);
  }, []);

  const changeVolumeWithFlash = useCallback(
    (delta: number) => {
      const next = Math.max(0, Math.min(1, state.volume + delta));
      controls.setVolume(next);
      // setVolume unmutes whenever the resulting level is > 0.
      flashVolume({ volume: next, muted: next === 0 ? state.muted : false });
    },
    [controls, state.volume, state.muted, flashVolume],
  );

  const toggleMuteWithFlash = useCallback(() => {
    controls.toggleMute();
    const nextMuted = !state.muted;
    flashVolume({ volume: state.volume, muted: nextMuted });
  }, [controls, state.muted, state.volume, flashVolume]);

  // Clear a pending volume-flash timer on unmount.
  useEffect(() => {
    return () => {
      if (volumeFlashTimerRef.current !== null) clearTimeout(volumeFlashTimerRef.current);
    };
  }, []);

  // ---------------------------------------------------------------------------
  // Auto-hide: the control bar is now FULLY decoupled from play/pause — a paused
  // bar can hide too. It shows on pointer activity and hides after idle (or, on
  // desktop, immediately on mouse-leave). Touch reveals/hides it via body taps
  // (onToggleControls). The only force-visible term left is the gate: while
  // !canPlay the spinner/terminal own the frame, so we keep the bar pinned on.
  //
  // controlsHiddenByTimer: true once the hide timer fires (or a mouse-leave /
  // touch tap hides). The computed barVisible below short-circuits to visible
  // when !canPlay, so we never call setState inside a useEffect body
  // (lint: react-hooks/set-state-in-effect).
  // ---------------------------------------------------------------------------

  const [controlsHiddenByTimer, setControlsHiddenByTimer] = useState(false);

  // Cancel any in-flight timer when the gate closes (and on unmount). We no
  // longer cancel on pause — the timer runs regardless of play state.
  useEffect(() => {
    if (!canPlay) {
      if (hideTimerRef.current !== null) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      // No setControlsHiddenByTimer here (would be setState-in-effect); barVisible
      // short-circuits to true while !canPlay, so any stale value is irrelevant.
    }
    return () => {
      if (hideTimerRef.current !== null) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [canPlay]);

  const resetHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    // Show controls immediately.
    setControlsHiddenByTimer(false);
    // Arm auto-hide whenever the gate is open — playing OR paused.
    if (canPlay) {
      hideTimerRef.current = setTimeout(() => {
        setControlsHiddenByTimer(true);
        hideTimerRef.current = null;
      }, CONTROLS_HIDE_DELAY_MS);
    }
  }, [canPlay]);

  // Hide the bar now (mouse-leave, or a touch tap on a visible bar).
  const hideControlsNow = useCallback(() => {
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setControlsHiddenByTimer(true);
  }, []);

  // ---------------------------------------------------------------------------
  // Pointer activity on container: reveal the bar + re-arm auto-hide.
  // ---------------------------------------------------------------------------

  const handlePointerActivity = useCallback(() => {
    // Suppress the reveal while a touch edge-seek burst is armed: a rapid edge
    // tap-train should seek without the control bar flickering up each tap.
    if (suppressEdgeRevealRef.current) return;
    resetHideTimer();
  }, [resetHideTimer]);

  // Dedicated pointerdown handler for the container. On touch, captures whether
  // the bar was hidden BEFORE the reveal so the onClickCapture on
  // control-bar-wrap can swallow the first click (the reveal gesture). On
  // desktop (non-touch) the flag stays false so the click is never swallowed.
  const handleContainerPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      swallowRevealClickRef.current =
        e.pointerType === "touch" && !barVisibleRef.current;
      // CenterControls sets suppressEdgeRevealRef synchronously on its own
      // (earlier-bubbling) pointerdown handler, so it is already current here:
      // skip the reveal while an edge-seek burst owns the gesture.
      if (suppressEdgeRevealRef.current) return;
      resetHideTimer();
    },
    [resetHideTimer],
  );

  // Capture-phase click handler shared by control-bar-wrap AND the
  // CenterControls wrapper. Kills the single click that was the "reveal"
  // tap — runs before any inner button's bubble onClick (control-bar
  // buttons, or the CenterControls centre ▶/⏸ button, which lives on a
  // SIBLING z-15 layer so it needs its own capture guard), so the button
  // never fires. Clears the flag immediately so the next tap is not
  // swallowed.
  const handleRevealSwallowClickCapture = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (swallowRevealClickRef.current) {
        e.stopPropagation();
        e.preventDefault();
        swallowRevealClickRef.current = false;
      }
    },
    [],
  );

  // Mouse-leave hides the bar immediately. Gated to non-touch: a touch's
  // pointerleave (which fires right after a tap lifts) must NOT insta-hide and
  // fight the tap-toggle / 2.5 s model.
  const handlePointerLeave = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "touch") return;
      hideControlsNow();
    },
    [hideControlsNow],
  );

  // Touch body-tap toggles the chrome. CenterControls only calls this when its
  // pre-reveal snapshot was VISIBLE (→ hide); the show case is handled by the
  // container's pointer-activity reveal, so reading the live bar state here
  // (which the reveal has already flipped to visible) is safe.
  const handleToggleControls = useCallback(() => {
    if (barVisibleRef.current) {
      hideControlsNow();
    } else {
      resetHideTimer();
    }
  }, [hideControlsNow, resetHideTimer]);

  // ---------------------------------------------------------------------------
  // Chapter navigation handlers (Q7 — double-back prev, disabled-on-last next)
  // ---------------------------------------------------------------------------

  const goToPrevChapter = useCallback(() => {
    const video = videoRef.current; if (!video) return;
    const idx = chapterIndexAt(normalizedChapters, video.currentTime);
    if (idx < 0) return;
    const curStart = normalizedChapters[idx].start;
    if (video.currentTime - curStart <= PREV_CHAPTER_RESTART_THRESHOLD && idx > 0) {
      controls.seek(normalizedChapters[idx - 1].start); // jump to previous chapter
    } else {
      controls.seek(curStart);                          // restart current chapter
    }
  }, [normalizedChapters, controls]);

  const goToNextChapter = useCallback(() => {
    const video = videoRef.current; if (!video) return;
    const idx = chapterIndexAt(normalizedChapters, video.currentTime);
    if (idx < 0 || idx >= normalizedChapters.length - 1) return; // no-op on last
    controls.seek(normalizedChapters[idx + 1].start);
  }, [normalizedChapters, controls]);

  const onSeekToChapter = useCallback(
    (start: number) => controls.seek(start),
    [controls],
  );

  // ---------------------------------------------------------------------------
  // Keyboard handler — scoped to the container (decision D2)
  // ---------------------------------------------------------------------------

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      // Typing guard: if focus is inside an editable element, pass through.
      const target = e.target as HTMLElement;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target.isContentEditable
      ) {
        return;
      }

      // Match on e.code (physical key position), NOT e.key. e.key returns the
      // CHARACTER the key produces under the active input layout, so the letter
      // shortcuts (k/j/l/m/f) silently broke under non-Latin layouts: a Thai
      // keyboard emits e.key "ก" for the physical K key, never "k". e.code is
      // layout-independent ("KeyK" regardless of language), so the shortcuts
      // work the same in every language. Space/arrows already had stable e.key
      // values; switching them to e.code too keeps one consistent scheme.
      switch (e.code) {
        case "Space":
        case "KeyK":
          e.preventDefault();
          controls.togglePlay();
          break;
        case "ArrowRight":
        case "KeyL":
          // Shift+→ (arrow key only, NOT L) → next chapter. Must guard BEFORE
          // the plain seek so the two don't double-fire (Q7 spec note).
          if (e.code === "ArrowRight" && e.shiftKey) { e.preventDefault(); goToNextChapter(); break; }
          seekByWithFlash(skipSeconds);
          break;
        case "ArrowLeft":
        case "KeyJ":
          // Shift+← (arrow key only, NOT J) → double-back prev chapter.
          if (e.code === "ArrowLeft" && e.shiftKey) { e.preventDefault(); goToPrevChapter(); break; }
          seekByWithFlash(-skipSeconds);
          break;
        case "ArrowUp":
          e.preventDefault();
          // H3: iOS Safari silently ignores HTMLMediaElement.volume, so the
          // graduated nudge + HUD would just lie to the user there. Mute (M,
          // below) is a real, working toggle on iOS and stays unaffected.
          if (!isIOS()) changeVolumeWithFlash(0.05);
          break;
        case "ArrowDown":
          e.preventDefault();
          if (!isIOS()) changeVolumeWithFlash(-0.05);
          break;
        case "KeyM":
          toggleMuteWithFlash();
          break;
        case "KeyF":
          toggleFullscreen();
          break;
        case "KeyC": {
          // T3 — authoring-only capture hotkey. Absent `capture` (watch) →
          // no-op, so watch never inherits it (Q6). Gated on canPlay to match
          // the Add-chapter button (disabled={!canPlay}) — without this, `C`
          // before the stream is ready would capture second 0.
          if (!capture) break;
          if (!canPlay) break;
          const video = videoRef.current;
          if (!video) break;
          capture.onCapture(Math.floor(video.currentTime));
          break;
        }
        default:
          break;
      }
    },
    [
      controls,
      toggleFullscreen,
      seekByWithFlash,
      skipSeconds,
      changeVolumeWithFlash,
      toggleMuteWithFlash,
      goToPrevChapter,
      goToNextChapter,
      capture,
      canPlay,
    ],
  );

  // ---------------------------------------------------------------------------
  // Watermark callbacks (stable via useCallback)
  // ---------------------------------------------------------------------------

  const handleOverlayReady = useCallback(() => {
    setWatermarkReady(true);
  }, []);

  const handleOverlayError = useCallback(() => {
    setWatermarkReady(false);
  }, []);

  // ---------------------------------------------------------------------------
  // Save-position helpers
  // ---------------------------------------------------------------------------

  const flushSavePosition = useCallback((opts: { track?: boolean } = {}) => {
    const { track = false } = opts;
    // T3: no progress capability (authoring) → NEVER write. Writing student
    // progress from admin authoring would be data corruption.
    if (!progress) return;
    // Prefer the live video element when it's still attached (pagehide /
    // visibilitychange call sites — the node is always live there). Fall back
    // to the last-known-position snapshot when it's not (the unmount-cleanup
    // call site below — videoRef.current is already null by the time a
    // passive-effect cleanup runs; see lastPositionRef comment above).
    const video = videoRef.current;
    const pos =
      video && video.currentTime > 0
        ? { currentTime: video.currentTime, duration: video.duration || null }
        : lastPositionRef.current;
    if (pos.currentTime === 0 || endedRef.current) return;
    // Fire-and-forget; savePosition never throws.
    const savePromise = savePosition(lessonId, pos.currentTime, pos.duration);
    // F21: only the THROTTLED IN-PLAY caller (scheduleSavePosition, armed off
    // active-playback timeupdate) tracks the outcome toward the sustained
    // save-failure chip. The pagehide/visibilitychange/unmount lifecycle
    // flush calls this with no args (track defaults false) — that's not
    // "active playback" and has no UI surface to report through, so it never
    // touches saveFailureCount, matching or breaking the streak silently.
    if (track) {
      void savePromise.then(
        (result) => {
          setSaveFailureCount((count) =>
            nextFailureCount(count, result.ok ? "ok" : result.kind),
          );
        },
        () => {
          // Defensive: savePosition's own contract is "never throws", but a
          // rejected promise here is still treated as an error rather than
          // silently dropped.
          setSaveFailureCount((count) => nextFailureCount(count, "error"));
        },
      );
    } else {
      void savePromise;
    }
    // T2 — notify the host shell (if any) so it can warm its local outline
    // mirror with the position this lesson is being left at. Every call site
    // of flushSavePosition (pagehide, visibility=hidden, and the unmount
    // cleanup below) reports through this one function, so onCommit fires
    // everywhere the server-side save does.
    progress.onCommit?.(lessonId, pos.currentTime);
  }, [lessonId, progress]);

  const scheduleSavePosition = useCallback(() => {
    // T3: no progress capability (authoring) → never arm the save timer.
    if (!progress) return;
    // Blocked once the video has ended (iron rule): stop trailing saves so the
    // reset-to-0 write from the `ended` handler is never clobbered.
    if (endedRef.current) return;
    // Throttle, not debounce: timeupdate fires ~4×/sec, so clearing and
    // re-arming on every tick would mean the timer never elapses during
    // continuous playback. Instead, if a save is already pending, let it run —
    // this guarantees a flush every SAVE_DEBOUNCE_MS while playing.
    if (saveTimerRef.current !== null) {
      return;
    }
    saveTimerRef.current = setTimeout(() => {
      // F21: this IS the active-playback save — track its outcome.
      flushSavePosition({ track: true });
      saveTimerRef.current = null;
    }, SAVE_DEBOUNCE_MS);
  }, [flushSavePosition, progress]);

  // ---------------------------------------------------------------------------
  // Mount effect: mint-bootstrap + HLS setup + protection controller
  // ---------------------------------------------------------------------------

  useEffect(() => {
    let cancelled = false;
    let hlsInstance: { loadSource: (url: string) => void; attachMedia: (el: HTMLVideoElement) => void; destroy: () => void } | null = null;
    let teardownSession: (() => void) | null = null;

    async function bootstrap() {
      const video = videoRef.current;
      if (!video) return;

      // T3: the session owns the mint endpoint + every failure→message
      // mapping. PlayerCore just renders result.message on failure.
      const result = await session.mint(lessonId);
      if (cancelled) return;

      if (!result.ok) {
        setTerminalMessage(result.message);
        setTerminalReason(result.reason ?? null);
        return;
      }

      const mintOk = result.value;

      // Seed the component-scope token cell. tokenRef is structurally a
      // TokenRef ({ current: TokenValue | null }); writing to tokenRef.current
      // here (inside an effect — not during render) is allowed by the lint
      // rule. The HLS loader and the session share this ref object, so a
      // token rotation by the session is immediately picked up on the next
      // loader request and by useThumbnailTrack's VTT fetch.
      tokenRef.current = { token: mintOk.token, expires: mintOk.expires };

      // Seed the seek-scoped thumbnail token (D1/D2). When the server provides
      // it, thumbnails resolve against this stable, long-lived token; flipping
      // thumbTokenReady re-renders so the thumbnail hooks switch to thumbTokenRef.
      // Fail-soft: if the server omits it, leave thumbTokenReady false so the
      // hooks keep using the rotating stream tokenRef (old behavior).
      if (mintOk.thumbToken != null && mintOk.thumbExpires != null) {
        thumbTokenRef.current = {
          token: mintOk.thumbToken,
          expires: mintOk.thumbExpires,
        };
        if (!cancelled) setThumbTokenReady(true);
      }

      // Dynamic import of hls.js — MUST be inside the effect, never at module top.
      const { default: Hls } = await import("hls.js");
      if (cancelled) return;

      // D5: Guard against browsers where hls.js MSE is unavailable (pre-MMS iPhones,
      // very old browsers). Show an honest message instead of a silent black box.
      if (!Hls.isSupported()) {
        setTerminalMessage(BOOTSTRAP_MESSAGES.unsupported);
        setTerminalReason("unsupported");
        return;
      }

      const loaderConfig = await createTokenLoaderConfig(tokenRef);
      if (cancelled) return;

      // D4: Tuned config — stability > bandwidth. Bigger forward buffer prevents
      // the brief stalls that interrupt lecture viewing on slow/variable connections.
      // abrEwmaDefaultEstimate seeds the ABR estimator with a realistic 1 Mbps
      // cold-start guess instead of hls.js's very conservative default, so the
      // first segment selection isn't ugly-low on a good connection.
      const hls = new Hls({
        loader: loaderConfig.loader,
        maxBufferLength: 60,          // seconds of forward buffer (stock: 30)
        maxMaxBufferLength: 600,      // hard cap (stock: 600, explicit for clarity)
        abrEwmaDefaultEstimate: 1_000_000, // 1 Mbps cold-start guess (bits/s)
        maxBufferHole: 0.5,           // gap-jump tolerance (stock: 0.1) — reduces stutter
      });
      hlsInstance = hls;
      hlsRef.current = hls;
      hlsInstanceRef.current = hls;
      hlsDestroyedRef.current = false;

      // Surface the manifest's renditions to the control bar's quality menu.
      // currentQuality stays the user's selection (-1 = Auto); we only read
      // heights here. A single-level manifest leaves the menu hidden.
      hls.on(Hls.Events.MANIFEST_PARSED, (...args: unknown[]) => {
        if (cancelled) return;
        const data = args[1] as { levels?: Array<{ height?: number }> };
        const levels = (data.levels ?? []).map((l, index) => ({
          index,
          // Bunny reports the rendition's width here; snap to the canonical
          // vertical resolution so the chooser reads 360p / 720p / 1080p.
          height: normalizeHeight(l.height ?? 0),
        }));
        setQualityLevels(levels);
      });

      // Track the rendition ABR actually switches to, so the Auto row can read
      // "Auto (1080p)". Fires on every adaptive switch while on Auto.
      hls.on(Hls.Events.LEVEL_SWITCHED, (...args: unknown[]) => {
        if (cancelled) return;
        const data = args[1] as { level?: number };
        if (typeof data.level === "number") setActiveQuality(data.level);
      });

      // D6: Fatal-error recovery ladder.
      // non-fatal → hls.js self-heals, no-op.
      // fatal NETWORK → bounded startLoad() retries (reuses Reconnecting banner),
      //   then destroy + terminal.
      // fatal MEDIA → recoverMediaError(); if it recurs, swapAudioCodec + recover;
      //   if it STILL recurs, destroy + terminal. A terminal step is required —
      //   without it a stream that never buffers loops swapAudioCodec() forever.
      // otherwise fatal → destroy + terminal message.
      const NET_RETRY_CAP = 4;
      hls.on(Hls.Events.ERROR, (...args: unknown[]) => {
        if (cancelled) return;
        const data = args[1] as { type?: string; details?: string; fatal?: boolean };
        if (data.fatal !== true) return; // non-fatal: hls.js self-heals

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (hlsNetRetriesRef.current < NET_RETRY_CAP) {
            hlsNetRetriesRef.current += 1;
            setHlsRecovering(true);
            hls.startLoad();
          } else {
            // Retries exhausted — give up, show terminal.
            hls.destroy();
            hlsDestroyedRef.current = true;
            hlsInstanceRef.current = null;
            setHlsRecovering(false);
            setTerminalMessage(BOOTSTRAP_MESSAGES.misconfigured);
            setTerminalReason("misconfigured");
          }
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          if (hlsMediaRetriesRef.current === 0) {
            // First recovery attempt: plain recoverMediaError().
            hlsMediaRetriesRef.current += 1;
            hls.recoverMediaError();
          } else if (hlsMediaRetriesRef.current === 1) {
            // Second attempt: swap audio codec then recover once more.
            hlsMediaRetriesRef.current += 1;
            hls.swapAudioCodec();
            hls.recoverMediaError();
          } else {
            // Both recovery attempts failed — give up rather than loop forever.
            hls.destroy();
            hlsDestroyedRef.current = true;
            hlsInstanceRef.current = null;
            setHlsRecovering(false);
            setTerminalMessage(BOOTSTRAP_MESSAGES.misconfigured);
            setTerminalReason("misconfigured");
          }
        } else {
          // Unknown fatal — give up.
          hls.destroy();
          hlsDestroyedRef.current = true;
          hlsInstanceRef.current = null;
          setTerminalMessage(BOOTSTRAP_MESSAGES.misconfigured);
          setTerminalReason("misconfigured");
        }
      });

      // Reset retry counters and clear the Reconnecting banner only once a segment
      // actually buffers. FRAG_BUFFERED is the sole "we're playing again" signal —
      // LEVEL_LOADED merely means the manifest parsed (fragments may still fail),
      // so resetting on it would prematurely clear the banner and let the
      // NETWORK_ERROR retry cap be bypassed.
      hls.on(Hls.Events.FRAG_BUFFERED, (...args: unknown[]) => {
        if (cancelled) return;
        void args; // data not needed here
        hlsNetRetriesRef.current = 0;
        hlsMediaRetriesRef.current = 0;
        setHlsRecovering(false);
      });

      hls.loadSource(mintOk.hlsUrl);
      // Publish the HLS URL so useThumbnailTrack can fire its VTT fetch. Guard
      // with !cancelled: React.StrictMode double-invokes effects (mount →
      // cleanup → mount), and the first cancelled run must not pollute state.
      if (!cancelled) setHlsUrl(mintOk.hlsUrl);
      hls.attachMedia(video);

      // T3: hand off to the injected session immediately after attachMedia,
      // exactly where the inline protection-controller wiring used to run.
      // Watch's session drives the full ProtectionController
      // (heartbeat/lease/access-check); authoring's session schedules its
      // lean re-mint timer. Either way PlayerCore just reads status/terminal
      // signals back through the ctx callbacks.
      teardownSession = session.attach({
        lessonId,
        video,
        tokenRef,
        setStatus: (s) => {
          if (!cancelled) setStatus(s);
        },
        setFailMessage: (message) => {
          if (!cancelled) setTerminalMessage(message);
        },
        setRemaining: (s) => {
          if (!cancelled) setRemaining(s);
        },
      });
    }

    void bootstrap();

    return () => {
      cancelled = true;
      // A4: guard against double-destroy — the takenover effect below may
      // have already destroyed this same instance via hlsInstanceRef.
      if (!hlsDestroyedRef.current) {
        hlsDestroyedRef.current = true;
        hlsInstance?.destroy();
      }
      hlsRef.current = null;
      hlsInstanceRef.current = null;
      teardownSession?.();
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [lessonId, session]);

  // ---------------------------------------------------------------------------
  // F12: terminal derivations (hoisted above the teardown effect so it can
  // depend on showTerminalOverlay). terminalMessage (bootstrap/HLS) wins over a
  // status-driven message, exactly as before.
  // ---------------------------------------------------------------------------
  const statusTerminalMessage =
    terminalMessage === null ? STATUS_TERMINAL_MESSAGES[status] ?? null : null;
  const showTerminalOverlay = terminalMessage !== null || statusTerminalMessage !== null;
  const terminalText = terminalMessage ?? statusTerminalMessage;

  // F13/Q5: optional secondary help line, same status-driven precedence as
  // statusTerminalMessage (a bootstrap/HLS terminalMessage has no status-keyed
  // help — it already carries its own full user-facing message).
  const terminalHelp =
    terminalMessage === null ? STATUS_TERMINAL_HELP[status] ?? null : null;

  // The reason feeding the action button, mirroring terminalText's precedence:
  // a stored bootstrap/HLS reason wins; otherwise the status IS the reason when
  // it's a terminal status.
  const statusReason: TerminalReason | null =
    STATUS_TERMINAL_MESSAGES[status] != null ? (status as TerminalReason) : null;
  const effectiveTerminalReason: TerminalReason | null =
    terminalMessage !== null ? terminalReason : statusReason;
  // The `?? DEFAULT_TERMINAL_ACTION` is load-bearing, not defensive dressing:
  // statusReason reaches TERMINAL_ACTIONS via a `status as TerminalReason` cast
  // that the compiler can't verify, so a future STATUS_TERMINAL_MESSAGES key
  // that isn't a TerminalReason would resolve to `undefined` here. Falling back
  // to "Back to course" keeps the "never a dead end" invariant even then.
  const terminalAction: TerminalAction =
    (effectiveTerminalReason !== null
      ? TERMINAL_ACTIONS[effectiveTerminalReason]
      : undefined) ?? DEFAULT_TERMINAL_ACTION;

  // ---------------------------------------------------------------------------
  // F12 — the moment the player reaches ANY terminal state, pause + tear down
  // HLS so the video can't keep playing (audio) behind the overlay. Every
  // terminal reason is non-recoverable; `reconnecting` is deliberately NOT
  // terminal so it stays excluded. hlsDestroyedRef guards double-destroy (the
  // bootstrap effect's own cleanup, and the fatal-HLS ERROR handlers above,
  // may already have destroyed the same instance).
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!showTerminalOverlay) return;
    videoRef.current?.pause();
    if (hlsInstanceRef.current && !hlsDestroyedRef.current) {
      hlsDestroyedRef.current = true;
      hlsInstanceRef.current.destroy();
      hlsInstanceRef.current = null;
    }
  }, [showTerminalOverlay]);

  // F12/a11y: move focus to the exit button when the terminal overlay appears.
  const terminalButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (showTerminalOverlay) terminalButtonRef.current?.focus();
  }, [showTerminalOverlay]);

  // ---------------------------------------------------------------------------
  // Video event handlers
  // ---------------------------------------------------------------------------

  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    // T3: no progress capability (authoring) → always open at 0, never resume.
    if (!progress) return;

    const initialPositionSeconds = progress.initialPositionSeconds;
    if (initialPositionSeconds > 0) {
      const duration = video.duration;
      // Guard against seeking past duration. Use a 5 s buffer from end.
      const seekTarget =
        !isNaN(duration) && initialPositionSeconds > duration - 5
          ? 0
          : initialPositionSeconds;
      if (seekTarget > 0) {
        video.currentTime = seekTarget;
      }
    }
  }, [progress]);

  // ---------------------------------------------------------------------------
  // Warm-on-ready: prime the sprite-sheet cache so the first hover is instant.
  //
  // Once the video element has its metadata AND hlsUrl is set, we speculatively
  // fetch sheet 0 (the video start) and the sheet containing the current playhead.
  // These two sheets cover the most common first-hover positions. Each guard:
  //   - warmOnReadyRef: fires exactly once per source; reset when hlsUrl changes.
  //   - sheetUrlForTime: returns null when metadata is absent (0/NaN dims) → safe.
  //   - seenSheets: deduplicates when sheet 0 and the current-time sheet coincide.
  // ---------------------------------------------------------------------------
  const warmOnReadyRef = useRef(false);
  useEffect(() => {
    // Reset the guard whenever the source changes so a new lesson warms its own sheets.
    warmOnReadyRef.current = false;
    if (!hlsUrl) return;

    const video = videoRef.current;
    if (!video) return;

    const onReady = () => {
      if (warmOnReadyRef.current) return; // already warmed for this source
      // D5 — skip the speculative warm-on-ready cache prime on a constrained
      // connection (Save-Data or 2g/slow-2g) so it never contends with HLS media
      // segments. The on-demand hover fetch is never gated. navigator.connection
      // is absent on iOS/Safari → the pure util defaults to allowing.
      if (!shouldPrefetchThumbnails(readConnection())) return;
      warmOnReadyRef.current = true;

      const base = new URL(".", hlsUrl).toString();
      const seenSheets = new Set<string>();

      for (const t of [0, video.currentTime]) {
        const sheetUrl = sheetUrlForTime({
          time: t,
          duration: video.duration,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          baseUrl: base,
        });
        if (sheetUrl && !seenSheets.has(sheetUrl)) {
          seenSheets.add(sheetUrl);
          const img = new Image();
          // Speculative warm-on-ready — low priority so it never contends with
          // HLS media segments. Only the on-demand hover image stays default.
          img.fetchPriority = "low";
          img.src = appendToken(sheetUrl, activeThumbnailTokenRef);
        }
      }
    };

    video.addEventListener("loadedmetadata", onReady);
    return () => {
      video.removeEventListener("loadedmetadata", onReady);
    };
  }, [hlsUrl, videoRef, activeThumbnailTokenRef]);

  // Recompute the active chapter index from the live playhead. Done inside
  // event handlers (not an effect) so the react-hooks/set-state-in-effect rule
  // is honoured; the functional-setState form re-renders only on an actual
  // boundary crossing.
  const refreshChapterIndex = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const idx = chapterIndexAt(normalizedChapters, video.currentTime);
    setCurrentChapterIndex((prev) => (prev === idx ? prev : idx));
  }, [normalizedChapters]);

  const handleTimeUpdate = useCallback(() => {
    // Keep the last-known-position snapshot fresh so flushSavePosition can
    // still recover it after videoRef.current goes null on unmount (see
    // lastPositionRef comment above videoRef's declaration).
    const video = videoRef.current;
    if (video) {
      lastPositionRef.current = { currentTime: video.currentTime, duration: video.duration || null };
    }
    scheduleSavePosition();
    refreshChapterIndex();
  }, [scheduleSavePosition, refreshChapterIndex]);

  // Seek completion (incl. the initial resume seek) refreshes the chapter
  // index too. While paused, no timeupdate fires, so a mid-lesson resume would
  // otherwise leave the widget frozen on chapter 0 until first play (F1).
  const handleSeeked = useCallback(() => {
    refreshChapterIndex();
  }, [refreshChapterIndex]);

  // ---------------------------------------------------------------------------
  // Video `ended` — distinct from the ProtectionStatus "ended" (access ended).
  // Stamps completion (D3) and shows the end-of-video card. The endedRef guard
  // stops any trailing throttled/pagehide save from clobbering the reset-to-0
  // write savePosition(..., completed=true) performs server-side.
  // ---------------------------------------------------------------------------

  const handleEnded = useCallback(() => {
    const video = videoRef.current;
    endedRef.current = true;               // stop trailing saves (iron rule)
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    // T3: no progress capability (authoring) → never write completion either.
    if (progress) {
      // Stamp completion: savePosition with completed=true resets position to
      // 0 and sets completedAt server-side (D3). Fire-and-forget; never throws.
      void savePosition(lessonId, video?.duration || 0, video?.duration || null, true);
    }
    setVideoEnded(true);
  }, [lessonId, progress]);

  // "Watch again" from the end card: clear the ended state and replay from 0.
  const handleReplay = useCallback(() => {
    endedRef.current = false;
    setVideoEnded(false);
    const video = videoRef.current;
    if (video) {
      video.currentTime = 0;
      void video.play?.();
    }
  }, []);

  const handleContinue = useCallback(() => {
    if (!nextLessonId) return;
    // T2 — a host shell (WatchShell) supplies onRequestNext to swap the
    // lesson in place; falling all the way back to router.push would re-run
    // the server component and tear down the fullscreen frame. Absent (e.g.
    // a bare CoursePlayer outside the shell), preserve the pre-T2 behavior.
    // T3: both now live on the endCard capability.
    if (endCard?.onRequestNext) {
      endCard.onRequestNext(nextLessonId);
    } else {
      router.push(`/watch/${nextLessonId}`);
    }
  }, [router, nextLessonId, endCard]);

  // ---------------------------------------------------------------------------
  // Flush on pagehide and visibilitychange (hidden).
  // Do NOT use beforeunload — spec-prohibited on mobile.
  // ---------------------------------------------------------------------------

  useEffect(() => {
    function handlePageHide() {
      flushSavePosition();
    }
    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        flushSavePosition();
      }
    }

    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [flushSavePosition]);

  // ---------------------------------------------------------------------------
  // T2 — flush on unmount. This component is keyed on lessonId by the FRAME
  // (course-player.tsx), so an in-place lesson switch unmounts THIS instance
  // wholesale rather than firing pagehide/visibilitychange — neither of which
  // fires for a same-document lesson swap. Without this, leaving a lesson via
  // the rail/Continue while the tab stays visible would never report its
  // final position to onCommitPosition, and the host shell's local mirror
  // would go stale (a revisit would show a resume position from long before
  // the last watched moment, or 0).
  //
  // Routed through a ref rather than a bare `[flushSavePosition]` dependency
  // so the cleanup only fires on a true unmount (key change / parent
  // teardown), not on every render where an inline onCommitPosition/onEnded
  // prop identity happens to change — flushSavePosition would otherwise be
  // re-created and this effect would tear down + re-run on every such render,
  // firing a spurious save each time.
  // ---------------------------------------------------------------------------
  const flushSavePositionRef = useRef(flushSavePosition);
  useEffect(() => {
    flushSavePositionRef.current = flushSavePosition;
  });
  useEffect(() => {
    return () => {
      flushSavePositionRef.current();
    };
  }, []);

  // ---------------------------------------------------------------------------
  // Speed control: sync playbackRate to <video>. Persistence is handled by the
  // localStorage-backed store (see writePlaybackRate); here we only mirror the
  // current rate onto the media element, including on first mount so a restored
  // rate applies as soon as the element exists.
  // ---------------------------------------------------------------------------

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Mirror the user's rate onto the element, surviving the resets MSE/hls.js
    // inflict. Two failure modes are handled here:
    //
    //   1. Reset-on-load. Per the HTML spec, loading a resource resets
    //      playbackRate to defaultPlaybackRate — hls.js triggers this as it
    //      (re)inits the source buffer, which happens MORE at high rates (the
    //      buffer drains faster and ABR re-switches). Setting defaultPlaybackRate
    //      too, and reasserting on the load-lifecycle events, covers it.
    //
    //   2. Assignment throws. A UA may reject an out-of-range rate with
    //      NotSupportedError. The prior code set defaultPlaybackRate FIRST and
    //      unguarded, so a throw there aborted the effect and left
    //      defaultPlaybackRate stale at 1 — so the next source re-init snapped
    //      playback back to 1× (the "3× reverts to 1×" bug). Each assignment is
    //      now isolated in try/catch: a rejected rate degrades to the UA's nearest
    //      supported value instead of silently reverting the whole player.
    const apply = () => {
      try {
        if (video.playbackRate !== playbackRate) video.playbackRate = playbackRate;
      } catch {
        // UA rejected this rate — leave the element at its current (clamped) rate.
      }
      try {
        video.defaultPlaybackRate = playbackRate;
      } catch {
        // Same: keep whatever default the UA will accept.
      }
    };

    // Restore the rate if the media silently reset it, but NOT mid-seek/stall:
    // hls.js nudges playbackRate during buffering recovery, and force-correcting
    // every ratechange there fought it in a feedback loop (the 3× freeze). Only
    // act once the element is progressing again and the rate has actually drifted.
    const restoreIfReset = () => {
      if (video.seeking) return;
      if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;
      if (video.playbackRate !== playbackRate) apply();
    };

    apply();
    video.addEventListener("loadeddata", apply);
    video.addEventListener("play", apply);
    video.addEventListener("ratechange", restoreIfReset);

    return () => {
      video.removeEventListener("loadeddata", apply);
      video.removeEventListener("play", apply);
      video.removeEventListener("ratechange", restoreIfReset);
    };
  }, [playbackRate]);

  // ---------------------------------------------------------------------------
  // Quality control: drive hls.currentLevel (-1 = Auto/ABR) from the menu.
  // ---------------------------------------------------------------------------

  // D3: Manual picks use nextLevel (switches at next segment boundary, no buffer
  // flush → no stall). Auto (-1) hands back to ABR via currentLevel = -1 — that
  // is the one case where currentLevel is the correct API knob.
  const handleQualityChange = useCallback((level: number) => {
    if (hlsRef.current) {
      if (level === -1) {
        hlsRef.current.currentLevel = -1; // restore ABR
      } else {
        hlsRef.current.nextLevel = level;  // graceful manual switch, no flush
      }
    }
    setCurrentQuality(level);
  }, []);

  // ---------------------------------------------------------------------------
  // Render helpers
  // ---------------------------------------------------------------------------

  // statusTerminalMessage / showTerminalOverlay / terminalText / terminalAction
  // are now computed above (hoisted ahead of the teardown effect) — see F12
  // terminal derivations block.

  // Reconnecting banner (non-blocking — do NOT pause).
  // D6: hlsRecovering reuses this banner for fatal-network startLoad() retries.
  const showReconnecting =
    terminalMessage === null && (status === "reconnecting" || hlsRecovering);

  // Centered spinner: gate pending (not terminal) OR mid-playback stall.
  const showSpinner =
    (!canPlay && !showTerminalOverlay) ||
    (canPlay && state.isBuffering && state.isPlaying);

  // ControlBar wrapper visibility (decision D-UI-7 auto-hide).
  // Decoupled from play state: a paused bar can hide too. Force visible while
  // the gate is pending (short-circuits timer state), OR while a BottomSheet is
  // open (menuOpen), OR while the scrubber is being actively dragged
  // (scrubbing — C1 fix: a stationary scrub-hold fires no container
  // pointermove, so without this term the hide timer could yank the bar out
  // from under a held-still drag). So the auto-hide timer can't pull the bar
  // out from behind an open sheet or an active drag. Menu-close re-arms the
  // hide timer (see onMenuOpenChange below — C2 fix), so a sheet held open
  // past the hide delay gets a fresh grace window on close instead of
  // vanishing instantly. When terminal: the bar is still in the DOM (tests
  // query it) but at z-20, visually covered by the terminal overlay at z-30.
  const barVisible =
    !showTerminalOverlay &&
    (menuOpen || scrubbing || !canPlay || !controlsHiddenByTimer);

  // Cursor-hide rides the same inactivity signal as the bar: when the chrome is
  // hidden by the auto-hide timer (playing + idle), hide the cursor too — both
  // windowed and fullscreen (the YouTube/Netflix feel). Any pointer activity
  // re-reveals both. Excludes the terminal-overlay case so its buttons stay
  // usable, which is why this keys off the timer rather than !barVisible.
  const cursorHidden = canPlay && controlsHiddenByTimer && !showTerminalOverlay;

  // CenterControls is active only when the gate is open and no terminal overlay
  // is showing (the spinner / terminal overlay at z-30 own those moments).
  const centerActive = canPlay && !showTerminalOverlay && !videoEnded;

  // Mirror barVisible into a ref (after-commit) so CenterControls can snapshot
  // the pre-interaction value at pointerdown for the touch reveal-first rule.
  useEffect(() => {
    barVisibleRef.current = barVisible;
  });

  // The fullscreen object ControlBar expects (UseFullscreenResult shape). Only
  // `isFullscreen`, `toggle`, and `exit` are read anywhere downstream of
  // ControlBar (grep-verified: no consumer reads `.mode`) — `mode` is filled in
  // for type-shape completeness only, approximated from isPseudoFullscreen
  // since the FRAME does not pass the raw mode down.
  const fullscreenForControlBar: UseFullscreenResult = {
    isFullscreen,
    mode: isPseudoFullscreen ? "pseudo" : "native",
    toggle: toggleFullscreen,
    exit: exitFullscreen,
  };

  // ---------------------------------------------------------------------------
  // Render
  //
  // This is the CORE's root element. It fills the exact same rect as the
  // FRAME's fullscreen container (h-full w-full) — the FRAME owns the
  // fullscreen sizing/positioning classes (containerClass) and the ref that
  // gets fullscreened; this div owns the interaction surface (tabIndex + the
  // 4 pointer/keyboard handlers) and all per-lesson chrome. `@container/player
  // select-none [-webkit-touch-callout:none]` are duplicated from the FRAME
  // here (rather than only living on the FRAME) so that `video.parentElement`
  // — the CORE root — still carries them, matching CP16/CP10's existing DOM
  // assertions and keeping container-query descendants working the same way.
  // ---------------------------------------------------------------------------

  return (
    <div
      className={`@container/player select-none [-webkit-touch-callout:none] relative h-full w-full outline-none${cursorHidden ? " cursor-none" : ""}`}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerMove={handlePointerActivity}
      onPointerDown={handleContainerPointerDown}
      onPointerLeave={handlePointerLeave}
    >
      {/* The real <video> element — z-0 (base layer).
          `rounded-xl` matches the container's radius so the video's own
          corners coincide with the overflow-hidden clip instead of poking
          past it — kills the 1px Chrome anti-alias seam on the rounded curve.
          Safe in every fullscreen mode: the container stays bg-black there, so
          a rounded video corner just reveals black-on-black (invisible). */}
      <video
        ref={videoRef}
        className="h-full w-full rounded-xl"
        playsInline
        disablePictureInPicture
        controlsList="nodownload"
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onSeeked={handleSeeked}
        onEnded={handleEnded}
      />

      {/* Watermark overlay — z-10. Rendered whenever a watermark capability is
          injected (ALWAYS true for watch — E2E contract; never for
          authoring, which has no viewer identity to burn in).
          Wraps in error boundary (fail-closed layer 2).
          WatermarkOverlay itself sets zIndex: 10 via inline style. */}
      {watermark && (
        <WatermarkErrorBoundary onError={handleOverlayError}>
          <WatermarkOverlay
            name={watermark.name}
            email={watermark.email}
            maskedId={watermark.maskedId}
            seed={watermark.seed}
            onReady={handleOverlayReady}
            onError={handleOverlayError}
          />
        </WatermarkErrorBoundary>
      )}

      {/* Watch-budget quiet chip — z-5. Strictly BELOW the watermark (z-10,
          forensic — must never be occluded) and pointer-events-none so it
          never intercepts clicks. Renders nothing until the session pushes a
          remaining budget within the quiet threshold (watchWarningText).
          Fix 3c — lives top-RIGHT (right-3 top-3; top-14 in pseudo-fullscreen
          to clear the exit-✕ button), freeing the top-left top-3 slot for
          the F21 save-failure chip below. */}
      <WatchBudgetChip remaining={remaining} isPseudoFullscreen={isPseudoFullscreen} />

      {/* F21 — sustained save-failure chip. Mirrors WatchBudgetChip's shape
          (role=status/aria-live=polite/pointer-events-none/z-5). Fix 3c moved
          the budget chip to the top-right, freeing top-left top-3 for this
          chip. Only appears after 3+ CONSECUTIVE tracked (active-playback)
          write errors; a later successful tracked save resets the streak and
          hides it. Gated on `progress` — authoring has no progress
          capability, never writes, and must never show this. Suppressed
          under a terminal overlay: a capped/ended/logged-out/taken-over
          screen already owns the user's attention, and this chip would just
          be visual noise underneath it. */}
      {chipVisible(saveFailureCount) && !showTerminalOverlay && progress && (
        <div
          data-testid="save-failure-chip"
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute left-3 top-3 z-[5] rounded-md border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white/70 backdrop-blur"
        >
          Trouble saving your progress
        </div>
      )}

      {/* Fix 2 — "Tap to unmute" chip: shown only when the two-stage
          autoplay attempt was blocked unmuted and had to fall back to a
          muted autoplay. Sits at top-24 in the left column, below the
          save-failure chip (top-3), so the two never collide. (The budget
          chip now lives in the top-right column per Fix 3c.) Unlike those
          quiet chips this one is INTERACTIVE (pointer-events-auto, a real
          button) since its whole point is to be tapped; it also still
          auto-clears after UNMUTE_CHIP_DURATION_MS so it never lingers for a
          viewer who plays on muted deliberately. */}
      {showUnmuteChip && (
        <button
          type="button"
          data-testid="unmute-chip"
          role="status"
          aria-live="polite"
          onClick={handleUnmuteChipClick}
          className="pointer-events-auto absolute left-3 top-24 z-[5] rounded-md border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white/70 backdrop-blur transition-colors hover:bg-black/60"
        >
          Tap to unmute
        </button>
      )}

      {/* Lesson-title overlay — z-15, pointer-events-none so it never steals the
          center click-to-toggle. Top-down gradient scrim mirrors the control bar's
          bottom-up gradient. Rides barVisible (same 300ms fade as the bar).
          In pseudo-fullscreen the exit-X sits top-right at z-30; widen the right
          padding (pr-14 > right-3 + size-9) so a truncated long title's ellipsis
          clears the button instead of sliding underneath it. Split pl-/pr- rather
          than px-3 so only ONE padding-right class is ever emitted (avoids the
          Tailwind px-3/pr-14 same-property collision, whose winner is
          stylesheet-order, not source-order). */}
      {title ? (
        <div
          data-testid="lesson-title-overlay"
          data-visible={barVisible ? "true" : "false"}
          className={`pointer-events-none absolute inset-x-0 top-0 z-[15] bg-gradient-to-b from-black/[0.78] via-black/40 to-transparent pl-3 pb-6 pt-2 transition-opacity duration-300 ${
            isPseudoFullscreen ? "pr-14" : "pr-3"
          } ${barVisible ? "opacity-100" : "opacity-0"}`}
        >
          <p className="truncate text-[15px] font-medium text-white">{title}</p>
        </div>
      ) : null}

      {/* Center click-layer — z-15 (between watermark z-10 and control bar
          z-20). Owns click-to-toggle, the persistent center play button, the
          action/seek flash, and desktop double-click fullscreen. On touch it
          runs the YouTube-style edge gesture: a double-tap arms a seek, then
          each further edge tap within the sustain window repeats the seek and
          ACCUMULATES the magnitude shown in the flash (5 / 10 / 15…). While a
          burst is armed it drives onRevealSuppressChange so the container does
          not pop the control bar up between taps. Inert unless centerActive. */}
      {/* onClickCapture here mirrors control-bar-wrap's swallow guard: the
          centre ▶/⏸ button lives on this SIBLING z-15 layer, so a reveal
          tap that materializes a ⏸ under the finger needs its own capture
          handler to be swallowed too (see handleRevealSwallowClickCapture). */}
      <div onClickCapture={handleRevealSwallowClickCapture}>
        <CenterControls
          active={centerActive}
          isPlaying={state.isPlaying}
          isTouch={isTouch}
          scrubbing={scrubbing}
          controlsVisible={barVisible}
          onTogglePlay={controls.togglePlay}
          onToggleControls={handleToggleControls}
          onSeekBy={seekByWithFlash}
          skipSeconds={skipSeconds}
          onFullscreen={toggleFullscreen}
          onSetControlsVisible={(v) => (v ? resetHideTimer() : hideControlsNow())}
          onRevealSuppressChange={(s) => {
            suppressEdgeRevealRef.current = s;
          }}
        />
      </div>

      {/* Seek flash — z-15, decorative, pointer-events-none. Pulsed by
          seekByWithFlash for every discrete ±5s seek (keyboard / Back-Forward
          buttons / touch double-tap). Renders nothing when idle. */}
      <SeekFlash flash={seekFlash} />

      {/* Volume flash — z-15, decorative, pointer-events-none. Pulsed by
          changeVolumeWithFlash / toggleMuteWithFlash for keyboard volume (↑/↓)
          and mute (M). Top-centre HUD. Renders nothing when idle. */}
      <VolumeFlash flash={volumeFlash} />

      {/* ControlBar wrapper — z-20. Auto-hidden while playing after idle.
          When terminal overlay is active (z-30) it visually covers this bar,
          but the bar stays in the DOM so tests can query the disabled play button.
          pointer-events:none while terminal to prevent accidental interaction. */}
      <div
        data-testid="control-bar-wrap"
        data-visible={barVisible ? "true" : "false"}
        inert={!barVisible}
        onClickCapture={handleRevealSwallowClickCapture}
        className={`absolute inset-x-0 bottom-0 z-20 transition-opacity duration-300 ${
          // M4: bottom safe-area padding ONLY in pseudo-fullscreen — the
          // windowed player already sits inside an inset rounded frame, so
          // extra edge padding there would just be dead space. In
          // pseudo-fullscreen the bar's own bottom edge IS the screen edge.
          isPseudoFullscreen ? "pb-[env(safe-area-inset-bottom)] " : ""
        }${
          barVisible
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      >
        <ControlBar
          videoRef={videoRef}
          state={state}
          controls={controls}
          isTouch={isTouch}
          viewportNarrow={viewportNarrow}
          onSkip={seekByWithFlash}
          skipSeconds={skipSeconds}
          onSkipSecondsChange={setSkipSeconds}
          fullscreen={fullscreenForControlBar}
          canPlay={canPlay}
          playbackRate={playbackRate}
          onPlaybackRateChange={setPlaybackRate}
          qualityLevels={qualityLevels}
          currentQuality={currentQuality}
          onQualityChange={handleQualityChange}
          activeQuality={activeQuality}
          onMenuOpenChange={(open) => {
            setMenuOpen(open);
            // C2 fix: the sheet/popover portals away from the container, so
            // its own interaction never resets the hide timer. The timer can
            // fire while the menu is open (masked by menuOpen above); on
            // close, re-arm it here so the bar gets a fresh grace window
            // instead of re-evaluating to hidden with zero grace.
            if (!open) resetHideTimer();
          }}
          thumbnailFor={thumbnailFor}
          prefetchUrlsFor={prefetchUrlsFor}
          onScrubbingChange={setScrubbing}
          onPreviewActiveChange={setPreviewActive}
          chapters={normalizedChapters}
          currentChapterIndex={currentChapterIndex}
          onSeekToChapter={onSeekToChapter}
          onPrevChapter={goToPrevChapter}
          onNextChapter={goToNextChapter}
        />
      </div>

      {/* T3 — Add-chapter button (authoring only, `capture` capability).
          Rides the same barVisible auto-hide fade as the control bar it sits
          above, but is a sibling (not a ControlBar child) so this refactor
          never has to touch control-bar.tsx. Never rendered for watch.

          Hidden while a menu is open (menuOpen) OR while the seek-preview card
          is showing (previewActive): both the Speed/Settings/Quality popovers
          and the floating seek thumbnail overlap this bottom-right button, so it
          steps aside for either. barVisible stays true while a menu is open (so
          the bar itself doesn't auto-hide), hence the explicit extra terms.

          No opacity transition: the menus and preview card appear/disappear
          instantly (conditional render, no animation), so the button toggles
          instantly too — a fade here would visibly lag what it's dodging. */}
      {capture && (
        <button
          type="button"
          data-testid="capture-chapter-button"
          disabled={!canPlay}
          onClick={() => {
            const video = videoRef.current;
            if (!video) return;
            capture.onCapture(Math.floor(video.currentTime));
          }}
          className={`absolute bottom-20 right-3 z-20 rounded-md bg-foreground/90 px-3 py-1.5 text-xs font-medium text-background shadow hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${
            barVisible && !menuOpen && !previewActive ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
        >
          {capture.buttonLabel ?? "Add chapter"}
        </button>
      )}

      {/* Terminal overlay — z-30: bootstrap failure OR session terminal status.
          F12: OPAQUE (bg-background, not the old translucent bg-background/80)
          — the teardown effect above already paused + tore down HLS, but an
          opaque overlay is belt-and-suspenders against any residual frame
          showing through, and every terminal reason now renders an exit
          action button (never a dead end). */}
      {showTerminalOverlay && terminalText !== null && (
        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-background text-center"
          role="status"
          aria-live="assertive"
        >
          <p className="px-6 text-sm font-medium text-foreground">
            {terminalText}
          </p>
          {terminalHelp !== null && (
            <p className="mt-2 px-6 text-xs text-foreground/60">
              {terminalHelp}
            </p>
          )}
          <button
            ref={terminalButtonRef}
            type="button"
            onClick={() => {
              // Belt-and-suspenders: SPA nav should auto-exit the Fullscreen
              // API, but exit explicitly first (safe when not fullscreen).
              exitFullscreen();
              // loggedout → re-auth (bare /login, no returnTo). Otherwise back
              // to the course.
              router.push(terminalAction.kind === "signin" ? "/login" : backHref);
            }}
            className="mt-4 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background hover:opacity-90"
          >
            {terminalAction.label}
          </button>
        </div>
      )}

      {/* End-of-video card — z-40: DOM `ended` event fired. Distinct from the
          access-ended terminal splash above (which is a ProtectionStatus,
          unrelated to this event) — different copy, different layer, never
          reuses "Your access has ended". The access-terminal always wins if
          both could apply (gated on !showTerminalOverlay). T3: gated on
          `endCard` too — authoring has no endCard capability, so the video
          just sits paused on `ended` with no card and no next-lesson nav. */}
      {videoEnded && !showTerminalOverlay && endCard && (
        <div
          data-testid="lesson-complete-card"
          className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-background/90 text-center"
          role="dialog"
          aria-live="polite"
        >
          <p className="px-6 text-base font-semibold text-foreground">
            {nextLessonId ? "Lesson complete" : "Course complete"}
          </p>
          <p className="px-6 text-sm text-foreground/70">
            {nextLessonId
              ? "Continue to the next lesson?"
              : "You've finished the last lesson."}
          </p>
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={handleReplay}
              className="rounded-md border border-foreground/30 px-4 py-2 text-sm font-medium text-foreground hover:bg-foreground/10"
            >
              Watch again
            </button>
            {nextLessonId && (
              <button
                type="button"
                onClick={handleContinue}
                className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background hover:opacity-90"
              >
                Continue to next lesson
              </button>
            )}
          </div>
        </div>
      )}

      {/* Reconnecting banner — z-30: non-blocking toast at top */}
      {showReconnecting && (
        <div
          className="absolute inset-x-0 top-0 z-30 flex items-center justify-center bg-yellow-500/80 px-3 py-1 text-xs font-medium text-black"
          role="status"
          aria-live="polite"
        >
          Reconnecting…
        </div>
      )}

      {/* Centered buffering / gate spinner — z-30. Never auto-hidden.
          Shown during gate pending (non-terminal) or mid-playback stall. */}
      {showSpinner && (
        <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
          <Loader2 className="size-10 animate-spin text-white/70" aria-hidden />
        </div>
      )}

      {/* Pseudo-fullscreen exit button — z-30. ALWAYS visible (exempt from auto-hide).
          Only rendered when pseudo-fullscreen is active. */}
      {isPseudoFullscreen && (
        <button
          type="button"
          aria-label="Exit fullscreen"
          onClick={exitFullscreen}
          // M4: notched devices (iPhone in landscape) cover a plain right-3
          // top-3 with the sensor housing — inline env() with a concrete
          // fallback keeps the button clear of the notch on ones that have
          // it, and is a no-op (adds 0) on ones that don't.
          style={{
            top: "calc(env(safe-area-inset-top) + 0.75rem)",
            right: "calc(env(safe-area-inset-right) + 0.75rem)",
          }}
          className="absolute z-30 flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70"
        >
          <X className="size-5" aria-hidden />
        </button>
      )}
    </div>
  );
}
