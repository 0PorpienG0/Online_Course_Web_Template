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
// CoursePlayer's public props are unchanged from before the split (byte-for-
// byte identical CoursePlayerProps) — this is purely a structural refactor,
// not a behavior change. `web/src/app/(app)/watch/[lessonId]/page.tsx` and
// the existing test suite were written against the pre-split component and
// both continue to work unmodified against this frame.

import { useRef } from "react";

import { useFullscreen } from "./use-fullscreen";
import { PlayerCore } from "./player-core";
import type { Chapter } from "./chapters";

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
   * T2 — in-place lesson switching. Forwarded verbatim to PlayerCore; see
   * PlayerCoreProps for the full contract. Absent → PlayerCore's pre-T2
   * router.push fallback.
   */
  onRequestNext?: (nextLessonId: string) => void;
  /** T2 — forwarded verbatim to PlayerCore; see PlayerCoreProps. */
  onCommitPosition?: (lessonId: string, positionSeconds: number) => void;
  /** T2 — forwarded verbatim to PlayerCore; see PlayerCoreProps. */
  autoPlay?: boolean;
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
  onRequestNext,
  onCommitPosition,
  autoPlay,
}: CoursePlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(containerRef);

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
          name={name}
          email={email}
          maskedId={maskedId}
          seed={seed}
          initialPositionSeconds={initialPositionSeconds}
          chapters={chapters}
          nextLessonId={nextLessonId}
          title={title}
          isFullscreen={fullscreen.isFullscreen}
          isPseudoFullscreen={isPseudoFullscreen}
          toggleFullscreen={fullscreen.toggle}
          exitFullscreen={fullscreen.exit}
          onRequestNext={onRequestNext}
          onCommitPosition={onCommitPosition}
          autoPlay={autoPlay}
        />
      </div>
    </div>
  );
}
