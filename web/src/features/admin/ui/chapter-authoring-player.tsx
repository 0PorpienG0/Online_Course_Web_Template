"use client";

// T5 — Chapter-authoring player (PR-B).
//
// A LEAN authoring player for teachers/admins to scrub a lesson's video and
// capture chapter markers at the playhead. It reuses the presentational player
// primitives (<ControlBar>, which itself renders <Scrubber>) plus the real
// media hooks (usePlayerControls / useFullscreen) and the token-appending HLS
// loader — but deliberately DOES NOT reuse the student watch player's
// ProtectionController.
//
// Why not the controller (the key difference vs. course-player.tsx / PlayerCore):
//   The watch controller re-mints on a heartbeat interval AND, on every beat,
//   POSTs a playback-lease claim/renew to /api/video-protect/heartbeat that
//   drives the concurrency-cap-of-1 and the watch-time cap. That is a STUDENT
//   playback concern. This is an admin AUTHORING surface: there is no watch cap
//   and no single-playhead lease to enforce. So this component keeps only the
//   part it needs — a single re-mint timer that swaps a fresh token into the
//   shared TokenRef the loader reads on every request (gap-free rotation) —
//   and issues ZERO heartbeat and ZERO lease calls. The ONLY network endpoint
//   it ever touches is POST /api/admin/chapters/mint.
//
// Token rotation mechanism (identical to the watch player's ref-swap, minus the
// controller): the loader reads `tokenRef.current` fresh on every playlist /
// segment request, so overwriting `.current` with a re-minted token is picked
// up transparently by the next request without reloading the source.
//
// Capture seam (T6 owns the marker CRUD + optimistic list):
//   The Capture button reads the live video's currentTime, floors it to whole
//   seconds, and surfaces it via `onCapture(startSeconds)`. This component holds
//   NO chapter CRUD state — T6 wires onCapture to createChapterAction and owns
//   the optimistic marker list, and supplies the resolved `chapters` back down
//   for the WYSIWYG segmented rail overlay (passed straight through to the
//   reused <ControlBar> → <Scrubber>).

import { useCallback, useEffect, useRef, useState } from "react";

import { ControlBar, DEFAULT_SKIP_SECONDS } from "@/features/player/control-bar";
import { usePlayerControls } from "@/features/player/use-player-controls";
import { useFullscreen } from "@/features/player/use-fullscreen";
import type { NormalizedChapter } from "@/features/player/chapters";
import { createTokenLoaderConfig } from "@/features/video-protect/hls-loader";
import type { TokenValue } from "@/features/video-protect/token-ref";

import { computeRefreshDelay } from "../compute-refresh-delay";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** The ONLY network endpoint this player touches. No heartbeat, no lease. */
const MINT_URL = "/api/admin/chapters/mint";

/**
 * Re-mint this many SECONDS before the current token expires so an in-flight
 * segment request never races the expiry. TTL is NOT hardcoded — the delay is
 * derived purely from the `expires` the server returns (the TOKEN_TTL_SECONDS
 * invariant stays entirely server-side). 30s of headroom on the server's ~300s
 * TTL leaves ample room for the re-mint round-trip.
 */
const REFRESH_BUFFER_SECONDS = 30;

/**
 * A background re-mint (refresh) that blips shouldn't tear down a working
 * player: retry a few times on a short delay before giving up. 5 × 5s = 25s of
 * retrying, which stays inside the 30s buffer above (the current token is still
 * valid the whole time), so a transient failure recovers gap-free. Only after
 * all retries are exhausted — by which point the old token has actually expired
 * — does the refresh path surface the terminal error. The INITIAL mint
 * (bootstrap) keeps failing fast; there is no working stream to preserve there.
 */
const REFRESH_RETRY_MS = 5000;
const REFRESH_MAX_RETRIES = 5;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface MintOkResponse {
  token: string;
  expires: number; // Unix seconds (Bunny CDN token expiry)
  hlsUrl: string;
  thumbToken?: string;
  thumbExpires?: number;
}

/** Terminal/minimal error states surfaced to the teacher (T6 route also guards). */
type MintFailReason =
  | "video_not_ready" // 409
  | "misconfigured" // 500 / network / parse
  | "forbidden" // 403 (not_staff / not_owner / admin_only)
  | "not_found" // 404
  | "bad_request" // 400
  | "loggedout" // 401
  | "unsupported"; // Hls.isSupported() === false

const FAIL_MESSAGES: Record<MintFailReason, string> = {
  video_not_ready: "This video is still processing. Try again once it's ready.",
  misconfigured: "Video unavailable.",
  forbidden: "You don't have access to edit this course.",
  not_found: "Lesson not found.",
  bad_request: "Video unavailable.",
  loggedout: "You've been logged out.",
  unsupported: "Your browser can't play this video.",
};

export interface ChapterAuthoringPlayerProps {
  /** The lesson whose video is being authored. */
  lessonId: string;
  /**
   * Called when the teacher clicks Capture — receives the current playhead
   * position floored to whole seconds. T6 wires this to createChapterAction +
   * an optimistic marker list. Optional so the player can render standalone.
   */
  onCapture?: (startSeconds: number) => void;
  /**
   * Duration-resolved chapters supplied by T6's marker list for the WYSIWYG
   * segmented rail. Passed straight through to <ControlBar> → <Scrubber>.
   * Default [] → a plain continuous rail (unchanged Scrubber behavior).
   */
  chapters?: NormalizedChapter[];
}

// ---------------------------------------------------------------------------
// Mint failure-reason resolution
// ---------------------------------------------------------------------------

/** Map a non-2xx mint response to a minimal failure reason. */
async function reasonFromResponse(res: Response): Promise<MintFailReason> {
  if (res.status === 401) return "loggedout";
  if (res.status === 404) return "not_found";
  if (res.status === 400) return "bad_request";
  if (res.status === 409) return "video_not_ready";
  if (res.status === 403) return "forbidden";
  return "misconfigured";
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ChapterAuthoringPlayer({
  lessonId,
  onCapture,
  chapters = [],
}: ChapterAuthoringPlayerProps): React.JSX.Element {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Stable token cell shared with the HLS loader. `.current` is null until the
  // first mint seeds it; the re-mint timer rotates it in place. Structurally a
  // TokenRef ({ current: TokenValue | null }).
  const tokenRef = useRef<TokenValue | null>(null);

  const [ready, setReady] = useState(false);
  const [failReason, setFailReason] = useState<MintFailReason | null>(null);

  // Gate the reused controls/scrubber until the stream is attached and healthy.
  const canPlay = ready && failReason === null;

  const { state, controls } = usePlayerControls(videoRef, { canPlay });
  const fullscreen = useFullscreen(containerRef);

  // Local playback-rate state (the reused ControlBar owns the speed UI; there is
  // no cross-lesson persistence to worry about in the authoring context).
  const [playbackRate, setPlaybackRate] = useState(1);
  const handlePlaybackRateChange = useCallback((rate: number) => {
    setPlaybackRate(rate);
    const video = videoRef.current;
    if (video) video.playbackRate = rate;
  }, []);

  // ---------------------------------------------------------------------------
  // Capture — read the live playhead, floor to whole seconds, surface via
  // onCapture. NO CRUD here (T6 owns the create + optimistic list).
  // ---------------------------------------------------------------------------
  const handleCapture = useCallback(() => {
    const video = videoRef.current;
    // Guard on canPlay so an early click (before HLS attaches, currentTime 0)
    // can't create a spurious marker at second 0. The button is also disabled.
    if (!video || !canPlay) return;
    onCapture?.(Math.floor(video.currentTime));
  }, [onCapture, canPlay]);

  // ---------------------------------------------------------------------------
  // Mount effect: mint bootstrap + HLS attach + single re-mint timer.
  //
  // The whole re-mint lifecycle lives inside this one effect (mirroring
  // PlayerCore's bootstrap) so the timer id, the cancelled flag, and the HLS
  // handle share a scope and tear down together — no hook-dependency tangle.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    let hls: {
      loadSource: (url: string) => void;
      attachMedia: (el: HTMLVideoElement) => void;
      destroy: () => void;
    } | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    // POST /api/admin/chapters/mint — the ONLY network call. Returns the parsed
    // body on 200, or null on any failure. On failure it sets failReason unless
    // `silent` is passed (the background refresh path retries first and only
    // surfaces the terminal error once its retries are exhausted, so it must
    // not tear down the working player on the first blip).
    async function mint(
      options: { silent?: boolean } = {},
    ): Promise<MintOkResponse | null> {
      const fail = (reason: MintFailReason) => {
        if (!cancelled && !options.silent) setFailReason(reason);
      };
      let res: Response;
      try {
        res = await fetch(MINT_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lessonId }),
        });
      } catch {
        fail("misconfigured");
        return null;
      }
      if (cancelled) return null;

      if (!res.ok) {
        const reason = await reasonFromResponse(res);
        fail(reason);
        return null;
      }

      try {
        const body = (await res.json()) as MintOkResponse;
        return cancelled ? null : body;
      } catch {
        fail("misconfigured");
        return null;
      }
    }

    // Schedule the SINGLE re-mint timer. Clears any prior timer first so there
    // is never more than one outstanding.
    function scheduleRefresh(expiresSeconds: number): void {
      if (timerId !== null) clearTimeout(timerId);
      const delay = computeRefreshDelay(
        expiresSeconds,
        Date.now() / 1000,
        REFRESH_BUFFER_SECONDS,
      );
      timerId = setTimeout(() => {
        timerId = null;
        void refresh();
      }, delay);
    }

    // Re-mint on the timer: fetch a fresh token, swap it into the shared ref so
    // the loader picks it up on the next request (gap-free), then reschedule.
    // ZERO heartbeat, ZERO lease — just another mint. A transient failure does
    // NOT go fatal: retry (silent) on a short delay while the current token is
    // still valid, and only surface the terminal error once retries run out.
    async function refresh(retriesLeft = REFRESH_MAX_RETRIES): Promise<void> {
      const body = await mint({ silent: true });
      if (cancelled) return;
      if (!body) {
        if (retriesLeft > 0) {
          timerId = setTimeout(() => {
            timerId = null;
            void refresh(retriesLeft - 1);
          }, REFRESH_RETRY_MS);
        } else {
          setFailReason("misconfigured");
        }
        return;
      }
      tokenRef.current = { token: body.token, expires: body.expires };
      scheduleRefresh(body.expires);
    }

    async function bootstrap(): Promise<void> {
      const video = videoRef.current;
      if (!video) return;

      const body = await mint();
      if (cancelled || !body) return;

      // Seed the shared token cell before attaching so the very first loader
      // request already carries the token.
      tokenRef.current = { token: body.token, expires: body.expires };

      const { loader } = await createTokenLoaderConfig(tokenRef);
      if (cancelled) return;

      const Hls = (await import("hls.js")).default;
      if (cancelled) return;

      if (!Hls.isSupported()) {
        setFailReason("unsupported");
        return;
      }

      hls = new Hls({ loader });
      hls.loadSource(body.hlsUrl);
      hls.attachMedia(video);

      if (!cancelled) setReady(true);

      // Arm the first re-mint against this token's expiry.
      scheduleRefresh(body.expires);
    }

    void bootstrap();

    return () => {
      cancelled = true;
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (hls) hls.destroy();
    };
    // lessonId is the only external input; the player is expected to be
    // remounted (keyed) if the lesson changes.
  }, [lessonId]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div
      ref={containerRef}
      data-testid="chapter-authoring-player"
      className="@container/player relative w-full overflow-hidden rounded-lg bg-black"
    >
      {/* Base video layer. No poster/watermark — this is an authoring surface. */}
      <video
        ref={videoRef}
        data-testid="authoring-video"
        className="block h-full w-full"
        playsInline
      />

      {/* Minimal error surface (T6's route also guards server-side). */}
      {failReason !== null && (
        <div
          role="alert"
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 px-6 text-center text-sm text-white"
        >
          {FAIL_MESSAGES[failReason]}
        </div>
      )}

      {/* Capture affordance — floors the live playhead and hands it to T6. */}
      <div className="absolute right-3 top-3 z-20">
        <button
          type="button"
          onClick={handleCapture}
          disabled={!canPlay}
          className="rounded bg-white/90 px-3 py-1.5 text-sm font-semibold text-black shadow transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          Capture chapter
        </button>
      </div>

      {/* Reused presentational chrome (renders the Scrubber internally). Wired
          to the video element for currentTime/duration/play-pause/seek. Quality
          and skip-config are inert here (single-stream authoring context). */}
      <div className="absolute inset-x-0 bottom-0 z-10">
        <ControlBar
          videoRef={videoRef}
          state={state}
          controls={controls}
          isTouch={false}
          viewportNarrow={false}
          onSkip={(seconds) => controls.seekBy(seconds)}
          skipSeconds={DEFAULT_SKIP_SECONDS}
          onSkipSecondsChange={() => {}}
          fullscreen={fullscreen}
          canPlay={canPlay}
          playbackRate={playbackRate}
          onPlaybackRateChange={handlePlaybackRateChange}
          qualityLevels={[]}
          currentQuality={-1}
          onQualityChange={() => {}}
          activeQuality={-1}
          chapters={chapters}
          onSeekToChapter={(start) => controls.seek(start)}
        />
      </div>
    </div>
  );
}
