"use client";

// Lane D — CoursePlayer: real player assembly (integration capstone).
//
// Composes:
//   - WatermarkOverlay (identity + drift)
//   - <video> element
//   - ProtectionController (heartbeat, watch-cap)
//   - hls.js (dynamic-imported in a mount effect — browser-only, never SSR)
//   - savePosition (resume, debounced)
//   - usePlayerControls (media state + gated commands)
//   - useFullscreen (native / pseudo fullscreen)
//   - ControlBar (presentational bottom bar)
//
// Fail-closed design (three independent layers, any one blocks play):
//   1. Overlay signals onError (missing identity) → watermarkReady stays false.
//   2. Overlay render throws → WatermarkErrorBoundary catches → watermarkReady=false.
//   3. Default: watermarkReady = false (never-signalled default).
//   canPlay = watermarkReady && status === "ok"
//
// hls.js is NEVER imported at module top level — it is browser-only and would
// break SSR/RSC. The import lives inside a mount useEffect.
//
// Bootstrap sequence:
//   Mount → POST /api/video-protect/mint → on 200:
//     createTokenRef → createTokenLoaderConfig → new Hls({ loader }) →
//     hls.loadSource(hlsUrl) → hls.attachMedia(video) →
//     createProtectionController → controller.attach(video) → controller.accessCheck()
//   On non-200: render terminal message + keep overlay over static poster.
//
// Resume: on loadedmetadata → seek to initialPositionSeconds (if > 0 and not near end).
// Position save: debounced 10 s during play + flush on pagehide / visibility=hidden.
// Speed: ephemeral pill-and-popover speed control in the ControlBar.
//
// Z-order layers (decision D3):
//   z-0  video (base)
//   z-10 WatermarkOverlay (ALWAYS rendered — E2E contract)
//   z-20 ControlBar wrapper (auto-hidden; opacity/pointer-events transition)
//   z-30 terminal overlay / reconnecting banner / spinner / pseudo-fs exit button
//   z-50 pseudo-fullscreen container (applied to the outer frame when active)

import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Loader2, X } from "lucide-react";

import { WatermarkOverlay } from "./watermark-overlay";
import { ControlBar } from "./control-bar";
import { usePlayerControls } from "./use-player-controls";
import { useFullscreen } from "./use-fullscreen";
import { savePosition } from "./save-position";
import { createProtectionController } from "@/features/video-protect/controller";
import { createTokenRef } from "@/features/video-protect/token-ref";
import { createTokenLoaderConfig } from "@/features/video-protect/hls-loader";
import type { ProtectionStatus } from "@/features/video-protect/controller";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CoursePlayerProps {
  lessonId: string;
  name: string;
  email: string;
  maskedId: string;
  seed: string;
  initialPositionSeconds: number;
}

// Mint API response shapes.
interface MintOkResponse {
  token: string;
  expires: number;
  hlsUrl: string;
}

type BootstrapFailReason =
  | "misconfigured" // 500
  | "capped" // 403 capped
  | "expired" // 403 expired
  | "none" // 403 none
  | "loggedout"; // 401

// Terminal messages per failure reason.
const BOOTSTRAP_MESSAGES: Record<BootstrapFailReason, string> = {
  misconfigured: "Video unavailable",
  capped: "You've used up your watch time",
  expired: "Your access has expired",
  none: "No access",
  loggedout: "You've been logged out",
};

// Status messages during playback (non-bootstrap).
const STATUS_TERMINAL_MESSAGES: Partial<Record<ProtectionStatus, string>> = {
  loggedout: "You've been logged out",
  capped: "You've used up your watch time",
  ended: "Your access has ended",
};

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

// ---------------------------------------------------------------------------
// CoursePlayer
// ---------------------------------------------------------------------------

export function CoursePlayer({
  lessonId,
  name,
  email,
  maskedId,
  seed,
  initialPositionSeconds,
}: CoursePlayerProps) {
  // --- Fail-closed state ---
  const [watermarkReady, setWatermarkReady] = useState(false);
  const [status, setStatus] = useState<ProtectionStatus>("idle");

  // Derived gate: BOTH required.
  const canPlay = watermarkReady && status === "ok";

  // --- Bootstrap state ---
  const [bootstrapFailReason, setBootstrapFailReason] =
    useState<BootstrapFailReason | null>(null);

  // --- Speed state ---
  const [playbackRate, setPlaybackRate] = useState<number>(1);

  // --- Auto-hide controls ---
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // --- Refs ---
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Track save-position debounce timer.
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---------------------------------------------------------------------------
  // Real hooks — wire media state + fullscreen
  // ---------------------------------------------------------------------------

  const { state, controls } = usePlayerControls(videoRef, { canPlay });
  const fullscreen = useFullscreen(containerRef);

  // ---------------------------------------------------------------------------
  // Auto-hide: show controls when paused or gate is pending; hide after idle.
  //
  // controlsHiddenByTimer: true only when the hide timer fires while playing.
  // The computed barVisible below forces controls on when !isPlaying || !canPlay,
  // so we avoid calling setState inside a useEffect (lint: react-hooks/set-state-in-effect).
  // ---------------------------------------------------------------------------

  const [controlsHiddenByTimer, setControlsHiddenByTimer] = useState(false);

  // Cancel any in-flight timer and reset hidden state when play/canPlay changes.
  useEffect(() => {
    // When paused or gate not ready, cancel the hide timer so it can't fire.
    if (!state.isPlaying || !canPlay) {
      if (hideTimerRef.current !== null) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      // We deliberately do NOT call setControlsHiddenByTimer here to avoid
      // calling setState synchronously in an effect body. Instead, barVisible
      // below short-circuits when !isPlaying || !canPlay to always be true,
      // making any stale controlsHiddenByTimer value irrelevant.
    }
    return () => {
      if (hideTimerRef.current !== null) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [state.isPlaying, canPlay]);

  const resetHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    // Show controls immediately.
    setControlsHiddenByTimer(false);
    // Schedule auto-hide only while playing.
    if (state.isPlaying && canPlay) {
      hideTimerRef.current = setTimeout(() => {
        setControlsHiddenByTimer(true);
        hideTimerRef.current = null;
      }, CONTROLS_HIDE_DELAY_MS);
    }
  }, [state.isPlaying, canPlay]);

  // ---------------------------------------------------------------------------
  // Pointer activity on container: reset hide timer.
  // ---------------------------------------------------------------------------

  const handlePointerActivity = useCallback(() => {
    resetHideTimer();
  }, [resetHideTimer]);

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

      switch (e.key) {
        case " ":
        case "k":
          e.preventDefault();
          controls.togglePlay();
          break;
        case "ArrowRight":
        case "l":
          controls.seekBy(5);
          break;
        case "ArrowLeft":
        case "j":
          controls.seekBy(-5);
          break;
        case "ArrowUp":
          controls.setVolume(Math.min(1, state.volume + 0.05));
          break;
        case "ArrowDown":
          controls.setVolume(Math.max(0, state.volume - 0.05));
          break;
        case "m":
          controls.toggleMute();
          break;
        case "f":
          fullscreen.toggle();
          break;
        default:
          break;
      }
    },
    [controls, fullscreen, state.volume],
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

  const flushSavePosition = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.currentTime === 0) return;
    // Fire-and-forget; savePosition never throws.
    void savePosition(lessonId, video.currentTime, video.duration || null);
  }, [lessonId]);

  const scheduleSavePosition = useCallback(() => {
    // Throttle, not debounce: timeupdate fires ~4×/sec, so clearing and
    // re-arming on every tick would mean the timer never elapses during
    // continuous playback. Instead, if a save is already pending, let it run —
    // this guarantees a flush every SAVE_DEBOUNCE_MS while playing.
    if (saveTimerRef.current !== null) {
      return;
    }
    saveTimerRef.current = setTimeout(() => {
      flushSavePosition();
      saveTimerRef.current = null;
    }, SAVE_DEBOUNCE_MS);
  }, [flushSavePosition]);

  // ---------------------------------------------------------------------------
  // Mount effect: mint-bootstrap + HLS setup + protection controller
  // ---------------------------------------------------------------------------

  useEffect(() => {
    let cancelled = false;
    let hlsInstance: { loadSource: (url: string) => void; attachMedia: (el: HTMLVideoElement) => void; destroy: () => void } | null = null;
    let detachController: (() => void) | null = null;
    let controllerInstance: ReturnType<typeof createProtectionController> | null = null;

    async function bootstrap() {
      const video = videoRef.current;
      if (!video) return;

      // POST /api/video-protect/mint
      let mintResponse: Response;
      try {
        mintResponse = await fetch("/api/video-protect/mint", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lessonId }),
        });
      } catch {
        if (!cancelled) setBootstrapFailReason("misconfigured");
        return;
      }

      if (cancelled) return;

      if (!mintResponse.ok) {
        // Parse the failure reason.
        let reason: BootstrapFailReason = "misconfigured";
        if (mintResponse.status === 401) {
          reason = "loggedout";
        } else if (mintResponse.status === 403) {
          try {
            const body = (await mintResponse.json()) as { reason?: string };
            if (body.reason === "capped") reason = "capped";
            else if (body.reason === "expired") reason = "expired";
            else if (body.reason === "none") reason = "none";
          } catch {
            // fallthrough — use default "misconfigured"
          }
        }
        if (!cancelled) setBootstrapFailReason(reason);
        return;
      }

      // 200 OK — parse the token/hlsUrl.
      let mintBody: MintOkResponse;
      try {
        mintBody = (await mintResponse.json()) as MintOkResponse;
      } catch {
        if (!cancelled) setBootstrapFailReason("misconfigured");
        return;
      }

      if (cancelled) return;

      // Build the token ref and HLS loader config.
      const tokenRef = createTokenRef({ token: mintBody.token, expires: mintBody.expires });

      // Dynamic import of hls.js — MUST be inside the effect, never at module top.
      const { default: Hls } = await import("hls.js");
      if (cancelled) return;

      const loaderConfig = await createTokenLoaderConfig(tokenRef);
      if (cancelled) return;

      // Create and wire HLS instance.
      const hls = new Hls({ loader: loaderConfig.loader });
      hlsInstance = hls;
      hls.loadSource(mintBody.hlsUrl);
      hls.attachMedia(video);

      // Create and wire protection controller.
      const controller = createProtectionController({
        lessonId,
        tokenRef,
        onStatusChange: (s) => {
          if (!cancelled) setStatus(s);
        },
      });
      controllerInstance = controller;
      detachController = controller.attach(video);
      // Fire one access-check beat so access is confirmed (status → "ok") right
      // away. Without it, status stays "idle" and the play button — gated on
      // status==="ok" — is disabled, so the player looks broken (black box, no
      // way to start). accessCheck() resets the server clock to null instead of
      // advancing it to now, so the idle gap between mount and the first play is
      // never credited (the first play beat then hits the lastBeatAt==null →
      // credit 0 path). It still retries/surfaces "reconnecting" on error.
      //
      // We deliberately do NOT arm the heartbeat interval here. The interval is
      // play-driven: attach() wires the `play` event → onPlay (which arms it)
      // and `pause` → onPause (which tears it down). Arming it at mount is what
      // used to drain watch time before playback ever started.
      void controller.accessCheck();
    }

    void bootstrap();

    return () => {
      cancelled = true;
      hlsInstance?.destroy();
      detachController?.();
      controllerInstance?.stop();
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [lessonId]);

  // ---------------------------------------------------------------------------
  // Video event handlers
  // ---------------------------------------------------------------------------

  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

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
  }, [initialPositionSeconds]);

  const handleTimeUpdate = useCallback(() => {
    scheduleSavePosition();
  }, [scheduleSavePosition]);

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
  // Speed control: sync playbackRate to <video>
  // ---------------------------------------------------------------------------

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // ---------------------------------------------------------------------------
  // Render helpers
  // ---------------------------------------------------------------------------

  // Status-driven terminal message (during playback, after bootstrap success).
  const statusTerminalMessage =
    bootstrapFailReason === null
      ? STATUS_TERMINAL_MESSAGES[status] ?? null
      : null;

  // Bootstrap failure message.
  const bootstrapMessage =
    bootstrapFailReason !== null ? BOOTSTRAP_MESSAGES[bootstrapFailReason] : null;

  const showTerminalOverlay = bootstrapMessage !== null || statusTerminalMessage !== null;
  const terminalText = bootstrapMessage ?? statusTerminalMessage;

  // Reconnecting banner (non-blocking — do NOT pause).
  const showReconnecting =
    bootstrapFailReason === null && status === "reconnecting";

  // Centered spinner: gate pending (not terminal) OR mid-playback stall.
  const showSpinner =
    (!canPlay && !showTerminalOverlay) ||
    (canPlay && state.isBuffering && state.isPlaying);

  // Pseudo-fullscreen layout swap (decision D1 + D-UI-4).
  const isPseudoFullscreen =
    fullscreen.mode === "pseudo" && fullscreen.isFullscreen;

  // Container class: pseudo-fullscreen swaps aspect-video for fixed inset-0.
  const containerClass = isPseudoFullscreen
    ? "fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-black"
    : "relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-black shadow-sm";

  // ControlBar wrapper visibility (decision D-UI-7 auto-hide).
  // Force visible when not playing or gate is pending (short-circuits timer state).
  // When terminal: the bar is still in the DOM (tests query it) but at z-20,
  // visually covered by the terminal overlay at z-30.
  const barVisible =
    !showTerminalOverlay &&
    (!state.isPlaying || !canPlay || !controlsHiddenByTimer);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="w-full">
      {/* ---- Video frame container ---- */}
      <div
        ref={containerRef}
        className={containerClass}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onPointerMove={handlePointerActivity}
        onPointerDown={handlePointerActivity}
      >
        {/* The real <video> element — z-0 (base layer) */}
        <video
          ref={videoRef}
          className="h-full w-full"
          playsInline
          disablePictureInPicture
          controlsList="nodownload"
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={handleTimeUpdate}
        />

        {/* Watermark overlay — z-10. ALWAYS rendered (E2E contract).
            Wraps in error boundary (fail-closed layer 2).
            WatermarkOverlay itself sets zIndex: 10 via inline style. */}
        <WatermarkErrorBoundary onError={handleOverlayError}>
          <WatermarkOverlay
            name={name}
            email={email}
            maskedId={maskedId}
            seed={seed}
            onReady={handleOverlayReady}
            onError={handleOverlayError}
          />
        </WatermarkErrorBoundary>

        {/* ControlBar wrapper — z-20. Auto-hidden while playing after idle.
            When terminal overlay is active (z-30) it visually covers this bar,
            but the bar stays in the DOM so tests can query the disabled play button.
            pointer-events:none while terminal to prevent accidental interaction. */}
        <div
          className={`absolute inset-x-0 bottom-0 z-20 transition-opacity duration-300 ${
            barVisible
              ? "opacity-100 pointer-events-auto"
              : "opacity-0 pointer-events-none"
          }`}
        >
          <ControlBar
            videoRef={videoRef}
            state={state}
            controls={controls}
            fullscreen={fullscreen}
            canPlay={canPlay}
            playbackRate={playbackRate}
            onPlaybackRateChange={setPlaybackRate}
          />
        </div>

        {/* Terminal overlay — z-30: bootstrap failure OR session terminal status */}
        {showTerminalOverlay && terminalText !== null && (
          <div
            className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-background/80 text-center"
            role="status"
            aria-live="assertive"
          >
            <p className="px-6 text-sm font-medium text-foreground">
              {terminalText}
            </p>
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
            onClick={fullscreen.exit}
            className="absolute right-3 top-3 z-30 flex size-9 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70"
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
