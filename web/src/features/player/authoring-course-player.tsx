"use client";

// T5 — AuthoringCoursePlayer: the authoring entry point of the unify-player
// plan (see playback-session.ts for the frozen DI contract this rides on).
//
// A thin composition seam: it renders the SAME <CoursePlayer> frame the
// student watch surface uses (grilled decision Q3 — "reuse the WHOLE frame")
// so authoring inherits the identical font (var(--font-roboto)), the
// fullscreen container + `:fullscreen` CSS, and the fullscreen hooks — but
// wires it for chapter authoring instead of student watch:
//   - session   = createAuthoringSession() (T4) — a lean re-mint timer, ZERO
//                 heartbeat/lease. Memoized once per mount.
//   - capture   = { onCapture } — renders the Add Chapter button + the
//                 authoring-only `C` capture hotkey (typing-guarded).
//   - watermark / progress / endCard — NEVER passed (grilled Q5/Q7/Q8): no
//                 watermark overlay, no progress writes, the video just sits
//                 paused on `ended` (no card, no autoplay/navigation).
//   - onPlayheadReady — forwarded straight through to CoursePlayer→PlayerCore
//                 so a host (T6's chapter-authoring-panel) gets a clean
//                 PlayheadHandle to drive Move/Jump/pause/resume without
//                 `querySelector` (grilled Q4).
//
// T6 mounts THIS component in chapter-authoring-panel.tsx and deletes the old
// admin/ui/chapter-authoring-player.tsx (which this supersedes).

import { useMemo } from "react";

import { CoursePlayer } from "./course-player";
import { createAuthoringSession } from "./authoring-session";
import type { Chapter } from "./chapters";
import type { PlayheadHandle } from "./playback-session";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AuthoringCoursePlayerProps {
  /** The lesson whose video is being authored. */
  lessonId: string;
  /**
   * Duration-resolved chapter markers for the WYSIWYG segmented rail.
   * Forwarded straight through to CoursePlayer→PlayerCore.
   */
  chapters?: Chapter[];
  /**
   * Lesson title shown as the top-of-frame overlay (same as watch). Optional.
   */
  title?: string;
  /**
   * Called when the teacher captures a chapter — via the Add Chapter button
   * or the `C` hotkey — with the floored playhead second. The host (T6's
   * authoring panel) wires this to createChapterAction and owns the
   * optimistic marker list; this component holds no chapter CRUD state.
   */
  onCapture: (startSeconds: number) => void;
  /**
   * Emits a clean imperative PlayheadHandle over the underlying <video> once
   * it is available, so the host can drive playback (Move/Jump/pause/resume)
   * without reaching in with `querySelector`.
   */
  onPlayheadReady?: (handle: PlayheadHandle) => void;
}

// ---------------------------------------------------------------------------
// AuthoringCoursePlayer
// ---------------------------------------------------------------------------

export function AuthoringCoursePlayer({
  lessonId,
  chapters,
  title,
  onCapture,
  onPlayheadReady,
}: AuthoringCoursePlayerProps) {
  // T4's authoring PlaybackSession. Memoized once per mount so its identity
  // is stable across re-renders — CoursePlayer forwards it straight into
  // PlayerCore's bootstrap effect, which is keyed on [lessonId, session].
  const session = useMemo(() => createAuthoringSession(), []);

  // Capability bundle for the Add Chapter button + `C` hotkey. Re-built only
  // when the caller's onCapture identity changes.
  const capture = useMemo(() => ({ onCapture }), [onCapture]);

  return (
    <CoursePlayer
      lessonId={lessonId}
      session={session}
      capture={capture}
      onPlayheadReady={onPlayheadReady}
      chapters={chapters}
      title={title}
      // No watermark / progress / endCard / autoPlay — authoring gets none
      // of the watch-only capabilities (grilled Q5/Q7/Q8). Since no `name` /
      // `email` / `maskedId` / `seed` / `initialPositionSeconds` are passed
      // either, CoursePlayer's own watch defaults never build (session is
      // injected — see course-player.tsx's file header).
    />
  );
}
