"use client";

// Lane D — CoursePlayer: the stable outer FRAME half of the T1 frame/core
// split.
//
// Why this split exists: a later task (in-place lesson switching) needs the
// fullscreen container to survive a lessonId change — re-fullscreening on
// every lesson swap would be jarring (and briefly kick native fullscreen
// out). So this component owns ONLY:
//   - useFullscreen(containerRef) — native/pseudo fullscreen state + the
//     element that actually gets fullscreened.
//   - The fullscreen-mode CSS (containerClass): aspect-video windowed vs.
//     fixed inset-0 pseudo-fullscreen, plus the `:fullscreen` pseudo-class
//     strips for native fullscreen.
//
// Every other piece of player state (bootstrap, HLS, protection controller,
// controls, chapters, save-position, etc.) lives in <PlayerCore>
// (./player-core.tsx), keyed on lessonId so it remounts wholesale on a lesson
// change while THIS frame — and the fullscreen element inside it — does not.
//
// CoursePlayer's public watch API is unchanged from before the split — a
// caller that passes today's exact watch prop set and no `session` gets
// byte-identical behavior — this is purely a structural refactor, not a
// behavior change for that call shape. `web/src/app/(app)/watch/[lessonId]/
// page.tsx` and the existing test suite were written against the pre-split
// component and both continue to work unmodified against this frame.
//
// T3 — PlayerCore is now driven by an injected `session` + capability bundles
// (see playback-session.ts) instead of hardcoding the watch flow. This is the
// component that builds the WATCH defaults so the guardrail — the ~3000-line
// course-player.test.tsx, which renders CoursePlayer with today's flat watch
// props (name/email/maskedId/seed/initialPositionSeconds/onCommitPosition/
// nextLessonId/onRequestNext/…) — stays green unmodified: this file's own
// public props never changed shape for that watch call site, only what it
// wires INTO PlayerCore underneath.
//   session   = createWatchSession() (memoized once — stable identity so the
//               PlayerCore mount effect, keyed on [lessonId, session], never
//               spuriously re-runs on an unrelated re-render).
//   watermark = { name, email, maskedId, seed }
//   progress  = { initialPositionSeconds, onCommit: onCommitPosition }
//   endCard   = { nextLessonId, onRequestNext }
//   capture   = absent (watch has no Add-chapter button / `C` hotkey — Q6).
//
// T5 — unify-player plan: CoursePlayer is now DI-AWARE so an authoring host
// (AuthoringCoursePlayer, T5) can render through this SAME frame instead of
// reinventing fullscreen/font/container chrome (grilled decision Q3 — "reuse
// the WHOLE frame"). Six new OPTIONAL injection props — `session`,
// `watermark`, `progress`, `endCard`, `capture`, `onPlayheadReady` — when
// present, OVERRIDE the watch defaults below and are forwarded straight
// through to PlayerCore. The watch-only identity/progress/next props
// (name/email/maskedId/seed/initialPositionSeconds/onCommitPosition/
// nextLessonId/onRequestNext) are now OPTIONAL themselves: they exist ONLY to
// build the default watch capabilities, and ONLY when no `session` is
// injected. When a `session` IS injected (authoring), we never synthesize
// watch watermark/progress/endCard from whatever identity props happen to be
// present — the authoring host simply never passes them, so authoring gets
// none of the three (no watermark overlay, no progress writes, no end card).

import { useMemo, useRef } from "react";

import { useFullscreen } from "./use-fullscreen";
import { PlayerCore } from "./player-core";
import { createWatchSession } from "./watch-session";
import type { Chapter } from "./chapters";
import type {
  PlaybackSession,
  WatermarkCapability,
  ProgressCapability,
  EndCardCapability,
  CaptureCapability,
  PlayheadHandle,
} from "./playback-session";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CoursePlayerProps {
  lessonId: string;
  // --- Watch-only identity/progress/next props. OPTIONAL (T5): used ONLY to
  // build the default watch capabilities (watermark/progress/endCard) below,
  // and ONLY when `session` is absent. An authoring caller injects `session`
  // and simply never passes these. ---
  name?: string;
  email?: string;
  maskedId?: string;
  seed?: string;
  initialPositionSeconds?: number;
  /**
   * YouTube-style chapter markers. Optional; omitting or passing fewer than 2
   * usable chapters disables all chapter UI (segment rail, widget, nav).
   */
  chapters?: Chapter[];
  /**
   * The lesson to advance to when THIS lesson's video ends (flattened order,
   * resolved server-side by the watch page via getCourseOutline). Null/undefined
   * = this is the last lesson → the end card shows a course-complete state with
   * no "continue" button.
   */
  nextLessonId?: string | null;
  /**
   * Lesson title shown as a top-of-frame overlay inside the player
   * (YouTube-style). Rides the same `barVisible` auto-hide signal as the
   * control bar. Omit/empty → no overlay. Non-interactive (label only).
   */
  title?: string;
  /**
   * F12: where the terminal overlay's "Back to course" button navigates.
   * Forwarded verbatim to PlayerCore; defaults to "/courses" there when
   * absent (authoring has no terminal-return concept and never passes this).
   */
  backHref?: string;
  /**
   * T2 — in-place lesson switching. Forwarded verbatim to PlayerCore; see
   * PlayerCoreProps for the full contract. Absent → PlayerCore's pre-T2
   * router.push fallback.
   */
  onRequestNext?: (nextLessonId: string) => void;
  /** T2 — forwarded verbatim to PlayerCore; see PlayerCoreProps. */
  onCommitPosition?: (lessonId: string, positionSeconds: number) => void;
  /** T2 — forwarded verbatim to PlayerCore; see PlayerCoreProps. */
  autoPlay?: boolean;

  // --- T5 — DI injection props (unify-player plan). Present → OVERRIDE the
  // watch defaults built above and forward straight through to PlayerCore. ---
  /** Override the default `createWatchSession()`. Authoring injects its own. */
  session?: PlaybackSession;
  /** Forwarded straight through to PlayerCore. Absent (authoring) → default. */
  watermark?: WatermarkCapability;
  /** Forwarded straight through to PlayerCore. Absent (authoring) → default. */
  progress?: ProgressCapability;
  /** Forwarded straight through to PlayerCore. Absent (authoring) → default. */
  endCard?: EndCardCapability;
  /** Forwarded straight through to PlayerCore. Absent (watch) → no button/hotkey. */
  capture?: CaptureCapability;
  /** Forwarded straight through to PlayerCore. */
  onPlayheadReady?: (handle: PlayheadHandle) => void;
}

// ---------------------------------------------------------------------------
// CoursePlayer — the FRAME
// ---------------------------------------------------------------------------

export function CoursePlayer({
  lessonId,
  name,
  email,
  maskedId,
  seed,
  initialPositionSeconds,
  chapters,
  nextLessonId,
  title,
  backHref,
  onRequestNext,
  onCommitPosition,
  autoPlay,
  session: injectedSession,
  watermark: injectedWatermark,
  progress: injectedProgress,
  endCard: injectedEndCard,
  capture,
  onPlayheadReady,
}: CoursePlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(containerRef);

  // T3 — the default watch playback session. Memoized once per mount so its
  // identity is stable across re-renders (it's a dependency of PlayerCore's
  // bootstrap effect); PlayerCore itself is keyed on lessonId, so a lesson
  // swap gets a fresh PlayerCore instance (and thus a fresh call to this
  // component's own render) but this particular session object doesn't need
  // to change with it — createWatchSession() carries no per-lesson state of
  // its own. Only USED when the caller doesn't inject its own `session`
  // (T5) — but always built so hook order stays unconditional.
  const defaultSession = useMemo(() => createWatchSession(), []);
  const session = injectedSession ?? defaultSession;

  // T5 — default watch capability bundles, built from the (now optional)
  // identity props, but ONLY when no `session` is injected — see file header.
  // When `session` IS injected (authoring), these stay undefined regardless
  // of whatever identity props happen to be present, so authoring never
  // accidentally inherits a watch watermark/progress/endCard.
  //
  // For the watch path (no injected session) ALWAYS return a defined watermark
  // capability, coercing any missing identity field to "". This preserves the
  // pre-refactor invariant that watch can never play unwatermarked: an
  // incomplete identity yields an all-empty (or partial) capability, which the
  // WatermarkOverlay treats as no-identity (hasIdentity=false → onError →
  // watermarkReady stays false → canPlay stays false — fail CLOSED). Returning
  // `undefined` here would instead drop the watermark term from the gate and
  // let a no-session render play with no overlay (fail OPEN).
  const defaultWatermark = useMemo<WatermarkCapability | undefined>(() => {
    if (injectedSession) return undefined;
    return {
      name: name ?? "",
      email: email ?? "",
      maskedId: maskedId ?? "",
      seed: seed ?? "",
    };
  }, [injectedSession, name, email, maskedId, seed]);

  const defaultProgress = useMemo<ProgressCapability | undefined>(() => {
    if (injectedSession) return undefined;
    if (initialPositionSeconds === undefined) return undefined;
    return { initialPositionSeconds, onCommit: onCommitPosition };
  }, [injectedSession, initialPositionSeconds, onCommitPosition]);

  const defaultEndCard = useMemo<EndCardCapability | undefined>(() => {
    if (injectedSession) return undefined;
    return { nextLessonId, onRequestNext };
  }, [injectedSession, nextLessonId, onRequestNext]);

  // T5 — an explicitly injected capability always overrides the watch
  // default (design rule: "when present, OVERRIDE the watch defaults").
  const watermark = injectedWatermark ?? defaultWatermark;
  const progress = injectedProgress ?? defaultProgress;
  const endCard = injectedEndCard ?? defaultEndCard;

  // Pseudo-fullscreen layout swap (decision D1 + D-UI-4).
  const isPseudoFullscreen =
    fullscreen.mode === "pseudo" && fullscreen.isFullscreen;

  // Container class: pseudo-fullscreen swaps aspect-video for fixed inset-0.
  // Native fullscreen keeps the windowed class but strips the windowed chrome
  // (rounded corners + aspect-ratio) via the CSS `:fullscreen` pseudo-class.
  // Driving this from CSS rather than React state means it tracks the browser's
  // actual fullscreen transition synchronously — no one-frame flash of the
  // rounded frame, and no dependence on the hook's isFullscreen. Without this
  // the 12px `rounded-xl` corners are kept in fullscreen, leaving black wedges
  // at the screen edges.
  //
  // The `:-webkit-full-screen` variants mirror the `:fullscreen` set for older
  // iPad (iPadOS 13–16.3), whose webkit-prefixed fullscreen does NOT match the
  // unprefixed `:fullscreen` pseudo-class — without them iPad keeps the rounded
  // corners. Both strips are CSS-only and thus real-browser-verified, not jsdom.
  //
  // `isolate` (isolation: isolate) forces a stacking context so WebKit actually
  // clips the inner <video> to the rounded corners — without it Safari/iPadOS
  // leaves the video's corners square, poking past the rounded frame.
  const containerClass = isPseudoFullscreen
    ? "fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-black"
    : "relative isolate aspect-video w-full overflow-hidden rounded-xl bg-black outline-none [&:fullscreen]:aspect-auto [&:fullscreen]:h-full [&:fullscreen]:w-full [&:fullscreen]:rounded-none [&:-webkit-full-screen]:aspect-auto [&:-webkit-full-screen]:h-full [&:-webkit-full-screen]:w-full [&:-webkit-full-screen]:rounded-none";

  return (
    <div
      className="w-full"
      // Player chrome font matches the mockup: Roboto with the same fallback
      // stack. var(--font-roboto) is registered on <html> by next/font.
      style={{
        fontFamily:
          "var(--font-roboto), 'Segoe UI', Arial, sans-serif",
      }}
    >
      {/* ---- Fullscreen frame — STABLE across lesson changes. This is the
          element useFullscreen() actually fullscreens; it does not unmount
          when lessonId changes, so fullscreen survives a lesson swap. All
          per-lesson state/chrome lives in the keyed <PlayerCore> below. ---- */}
      <div ref={containerRef} className={`@container/player select-none [-webkit-touch-callout:none] ${containerClass}`}>
        <PlayerCore
          key={lessonId}
          lessonId={lessonId}
          session={session}
          watermark={watermark}
          progress={progress}
          endCard={endCard}
          capture={capture}
          onPlayheadReady={onPlayheadReady}
          chapters={chapters}
          title={title}
          backHref={backHref}
          isFullscreen={fullscreen.isFullscreen}
          isPseudoFullscreen={isPseudoFullscreen}
          toggleFullscreen={fullscreen.toggle}
          exitFullscreen={fullscreen.exit}
          autoPlay={autoPlay}
        />
      </div>
    </div>
  );
}
