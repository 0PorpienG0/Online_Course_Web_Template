// The DI seam that unifies the watch player and the chapter-authoring player on
// a single <PlayerCore>. Everything a player needs that DIFFERS between the two
// use-cases is expressed here as an injected strategy (PlaybackSession) plus a
// set of optional capability bundles. Everything that is the SAME — chrome,
// controls, keyboard, chapters, fullscreen, HLS setup, thumbnails, wake-lock —
// stays hardcoded in PlayerCore, so the two can never drift again.
//
//   watch     → CoursePlayer builds a watch session (video-protect mint +
//               ProtectionController heartbeat/lease) + watermark + progress +
//               end-card capabilities. This is the DEFAULT when no session is
//               injected, so CoursePlayer's public watch API is unchanged.
//   authoring → an admin session (chapters mint + lean re-mint timer, zero
//               heartbeat/lease) + a capture capability, and NO watermark /
//               progress / end-card.
//
// The ~3000-line course-player.test.tsx exercises the watch path through
// CoursePlayer and is the regression guardrail: it must stay green unchanged.

import type { TokenRef } from "@/features/video-protect/token-ref";
import type { ProtectionStatus } from "@/features/video-protect/controller";
import type { BootstrapFailReason } from "./watch-session";

// ---------------------------------------------------------------------------
// Mint
// ---------------------------------------------------------------------------

/** Shape both mint endpoints return on success (Bunny CDN token + hls url). */
export interface MintOk {
  token: string;
  /** Absolute expiry as a Unix timestamp in seconds. */
  expires: number;
  hlsUrl: string;
  /**
   * Long-lived seek-scoped thumbnail token (D1/D2). Optional: a server that
   * omits it triggers the fail-soft path (thumbnails fall back to the rotating
   * stream token). PlayerCore seeds thumbTokenRef from these when present.
   */
  thumbToken?: string;
  thumbExpires?: number;
}

/**
 * Result of a mint attempt. The session owns the endpoint URL/body AND the
 * mapping of every failure status to a user-facing terminal message, so
 * PlayerCore just renders `message` in its terminal overlay. (HLS-layer
 * failures — unsupported browser, fatal network/media — are owned by
 * PlayerCore itself, not the session.)
 *
 * F12: the failure variant ALSO optionally carries the underlying
 * `BootstrapFailReason` alongside `message`, so the terminal overlay can pick
 * an exit action (e.g. loggedout → re-auth, everything else → back to the
 * course) instead of dead-ending on the message alone. The watch session maps
 * every failure to a reason; the authoring session only ever supplies
 * `"loggedout"` (its other failure reasons have no watch-side equivalent) or
 * omits it entirely, which the view treats as "back to course".
 */
export type MintResult =
  | { ok: true; value: MintOk }
  | { ok: false; message: string; reason?: BootstrapFailReason };

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

/**
 * The gate/terminal signal PlayerCore's `canPlay` and status UI read.
 *
 * It is the watch ProtectionStatus superset: the watch session drives the full
 * range (idle → ok, reconnecting, loggedout, capped, ended, takenover) via its
 * controller; the authoring session only ever emits "idle" → "ok" (it has no
 * lease/heartbeat), so the watch-only status UI stays dormant for authoring.
 */
export type SessionStatus = ProtectionStatus;

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

/** Handles PlayerCore hands the session so it can drive the player post-mint. */
export interface SessionAttachContext {
  lessonId: string;
  video: HTMLVideoElement;
  /**
   * The shared token cell the HLS loader reads on every segment request. The
   * session rotates it IN PLACE (watch: on each heartbeat response; authoring:
   * on each re-mint) so rotation is transparent to hls.js.
   */
  tokenRef: TokenRef;
  /** Push a gate/terminal status. Ignored by PlayerCore after unmount. */
  setStatus: (status: SessionStatus) => void;
  /**
   * Surface a terminal failure that happens AFTER a successful bootstrap
   * (e.g. authoring's re-mint retries exhausted). Renders the terminal overlay.
   */
  setFailMessage: (message: string) => void;
  /**
   * Server-authoritative remaining watch-budget seconds from the last beat;
   * null = uncapped.
   */
  setRemaining?: (seconds: number | null) => void;
}

/**
 * The injected playback strategy. One `mint` + one `attach`; the session keeps
 * whatever timers/controllers it needs in the closure `attach` returns.
 */
export interface PlaybackSession {
  /**
   * POST the mint endpoint and map the response. Called once at bootstrap by
   * PlayerCore; the session also re-calls this internally for token rotation
   * when it owns rotation (authoring re-mint).
   */
  mint(lessonId: string): Promise<MintResult>;

  /**
   * Called ONCE, immediately after `hls.attachMedia(video)`. Wires the session
   * to the live player:
   *   - watch    → createProtectionController({ lessonId, tokenRef, onStatusChange })
   *                + controller.attach(video) + one controller.accessCheck().
   *   - authoring → schedule the single re-mint timer (computeRefreshDelay +
   *                 silent retry inside the buffer), then setStatus("ok").
   * Returns a teardown run on unmount (stop controller / clear timer).
   */
  attach(ctx: SessionAttachContext): () => void;
}

// ---------------------------------------------------------------------------
// Capabilities — optional bundles PlayerCore turns on when present
// ---------------------------------------------------------------------------

/**
 * Watch identity for the WatermarkOverlay. Present → overlay renders and the
 * gate requires `watermarkReady`. Absent (authoring) → no overlay, and the
 * gate drops the watermark term (stream-ready only).
 */
export interface WatermarkCapability {
  name: string;
  email: string;
  maskedId: string;
  seed: string;
}

/**
 * Progress persistence. Present (watch) → resume to initialPositionSeconds and
 * debounced savePosition writes + completion write. Absent (authoring) → open
 * at 0, no writes ever (writing student progress from admin authoring would be
 * data corruption — grilled decision Q5).
 */
export interface ProgressCapability {
  initialPositionSeconds: number;
  /** Notify a host shell of the last playhead on flush (in-place lesson swap). */
  onCommit?: (lessonId: string, positionSeconds: number) => void;
}

/**
 * End-of-video behavior. Present (watch) → end card + next-lesson navigation.
 * Absent (authoring) → video sits paused on `ended`, no card, no autoplay
 * (grilled decision Q7).
 */
export interface EndCardCapability {
  /** null/undefined = last lesson → course-complete card, no continue button. */
  nextLessonId?: string | null;
  /** When set, Continue calls this instead of router.push(`/watch/${id}`). */
  onRequestNext?: (nextLessonId: string) => void;
}

/**
 * Chapter-capture (authoring only). Present → renders the Add Chapter button
 * and enables the authoring-only `C` capture hotkey (typing-guarded so it never
 * fires inside the title input). `onCapture` receives the floored playhead
 * second. Watch never receives this, so it can't inherit the hotkey (Q6).
 */
export interface CaptureCapability {
  onCapture: (startSeconds: number) => void;
  /** Button label; defaults to "Add chapter". */
  buttonLabel?: string;
}

/**
 * A clean imperative handle over the underlying <video>, handed OUT to a host
 * (the authoring panel) so Move/Jump/pause/resume stop reaching in with
 * `querySelector("video")` (grilled decision Q4).
 */
export interface PlayheadHandle {
  /** Floored current playhead in seconds, or null when the video isn't ready. */
  readPlayhead: () => number | null;
  /** Seek to an absolute second. */
  seek: (seconds: number) => void;
  play: () => void;
  pause: () => void;
  isPaused: () => boolean;
}
