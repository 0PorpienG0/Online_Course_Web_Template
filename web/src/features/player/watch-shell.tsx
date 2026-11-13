"use client";

// T2 — WatchShell: the client shell that switches lessons IN PLACE.
//
// Why this exists: the watch page's server render used to mount a fresh
// <CoursePlayer> (and a fresh page shell) on every /watch/[lessonId]
// navigation. A `router.push` between lessons re-runs the server component —
// which is exactly what T1's frame/core split was built to survive, but only
// if the CLIENT never triggers that re-run in the first place. This
// component is the piece that stops it: it owns `currentLessonId` and
// re-sources the video by changing a PROP on a single, un-keyed
// <CoursePlayer> instance, never by navigating. The fullscreen frame
// (course-player.tsx) and its internal `key={lessonId}` PlayerCore (T1) do
// the rest — PlayerCore remounts on the new lessonId, the frame does not.
//
// State model:
//   - `currentLessonId` — the lesson currently shown. Updated OPTIMISTICALLY
//     the moment the user picks a new lesson (rail click, Continue, or
//     popstate), before switchLessonAction resolves.
//   - `outline` / `summary` / `courseTotal` — a local mirror of the course
//     outline (progress, totals), seeded from the initial server payload and
//     refreshed whenever a swap resolves `ok` (fresh progress from the
//     server).
//   - `mirror` — a per-lesson cache of `{ title, initialPositionSeconds,
//     chapters }`, seeded for the entry lesson and warmed (a)
//     optimistically from `outline` the first time a lesson is selected, and
//     (b) authoritatively once switchLessonAction resolves `ok` for it. D3:
//     `onCommitPosition` (fired by PlayerCore on pagehide/hidden/unmount)
//     keeps a lesson's cached position current even while the user is away
//     from it, so revisiting resumes from the right spot instantly.
//   - `comingSoonLessonId` — set when the CURRENT lesson turns out to have no
//     recorded video; renders the coming-soon card in place of the player
//     without rolling back (only reachable windowed — fullscreen hides the
//     rail and Continue only targets recorded lessons).
//
// Failure handling: a swap that resolves `no_access` / `not_found` / `error`
// rolls `currentLessonId` (and the URL) back to the lesson the user was
// actually on. `coming_soon` does NOT roll back — it renders in place for the
// newly selected (unrecorded) lesson.
//
// History: pushState on every user-initiated swap (never on a popstate-
// driven one — the browser already moved the stack). See the `linking-and-
// navigating` / `single-page-applications` Next.js docs: pushState/popstate
// are App-Router-integrated (sync with usePathname/useSearchParams) without
// forcing a server re-render, which is exactly the "shallow routing" this
// component relies on. `router.push` is never used for a lesson swap.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import { CoursePlayer } from "./course-player";
import { LessonSwitchAlert } from "./lesson-switch-alert";
import { switchLessonAction } from "./switch-lesson-action";
import {
  flattenLessons,
  nextRecordedInFlattenedOrder,
  type CourseOutline as CourseOutlineData,
  type OutlineSummary,
} from "./outline-core";
import type { Chapter } from "./chapters";
import { CourseWatchRail } from "@/features/course-site/course-watch-rail";
import { OverlayScrollbar } from "@/shared/ui/overlay-scrollbar";
import { WATCH_COPY } from "./watch-copy";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WatchShellProps {
  initialLessonId: string;
  initialOutline: CourseOutlineData;
  initialChapters: Chapter[];
  initialTitle: string;
  initialPositionSeconds: number;
  courseTitle: string;
  courseSlug: string;
  /** Single-column fallback when the course has < 2 lessons (T3's
   * `showRail`). Static for the life of a watch session. */
  showRail: boolean;
  initialSummary: OutlineSummary;
  initialCourseTotal: string | null;
  // --- Watermark identity, computed server-side by the page ---
  name: string;
  email: string;
  maskedId: string;
  seed: string;
}

interface LessonMirrorEntry {
  title: string;
  initialPositionSeconds: number;
  chapters: Chapter[];
}

type LessonMirror = Record<string, LessonMirrorEntry>;

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/**
 * Best-effort mirror entry for a lesson we haven't fetched full detail for
 * yet (title/position from the outline; chapters unknown until a
 * switchLessonAction resolves). Used to feed the player an instant,
 * optimistic render the FIRST time a lesson is selected. Returns null if the
 * lesson isn't in the outline (shouldn't happen via the rail, but a bad
 * popstate id is possible).
 */
function entryFromOutline(
  outline: CourseOutlineData,
  lessonId: string,
): LessonMirrorEntry | null {
  const lesson = flattenLessons(outline).find((l) => l.id === lessonId);
  if (!lesson) return null;
  return {
    title: lesson.title,
    initialPositionSeconds: lesson.progress.positionSeconds,
    chapters: [],
  };
}

/** Extracts the lessonId from a `/watch/<id>` pathname. Fallback for a
 * popstate event whose `state` didn't carry our `{ lessonId }` shape. */
function lessonIdFromPathname(pathname: string): string | null {
  const match = pathname.match(/^\/watch\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

// ---------------------------------------------------------------------------
// WatchShell
// ---------------------------------------------------------------------------

export function WatchShell({
  initialLessonId,
  initialOutline,
  initialChapters,
  initialTitle,
  initialPositionSeconds,
  courseTitle,
  courseSlug,
  showRail,
  initialSummary,
  initialCourseTotal,
  name,
  email,
  maskedId,
  seed,
}: WatchShellProps) {
  const [currentLessonId, setCurrentLessonId] = useState(initialLessonId);
  const [outline, setOutline] = useState<CourseOutlineData>(initialOutline);
  const [summary, setSummary] = useState<OutlineSummary>(initialSummary);
  const [courseTotal, setCourseTotal] = useState<string | null>(initialCourseTotal);
  const [mirror, setMirror] = useState<LessonMirror>(() => ({
    [initialLessonId]: {
      title: initialTitle,
      initialPositionSeconds,
      chapters: initialChapters,
    },
  }));
  // The CURRENT lesson has no recorded video (windowed-only path — Continue
  // always targets a recorded lesson, and the rail is hidden in fullscreen).
  const [comingSoonLessonId, setComingSoonLessonId] = useState<string | null>(null);
  // Fix 2 — true on the very first render: the initial /watch load now
  // attempts autoplay too (PlayerCore's two-stage attemptAutoplay handles the
  // browser blocking an unmuted attempt). Every handleSelect call re-sets
  // this explicitly afterwards (true for rail/Continue, false for popstate
  // restore or a failed-swap rollback), so the initial `true` only ever
  // drives the very first PlayerCore mount.
  const [autoPlayFlag, setAutoPlayFlag] = useState<boolean | undefined>(true);
  // F15 — silent failed lesson switch. null = hidden; an object (possibly
  // with a null title) = shown. Cleared at the start of every fresh select
  // attempt (so a retry — success or failure — never shows a stale banner)
  // and via a 6s fallback timer so it never lingers forever unattended.
  const [switchFailed, setSwitchFailed] = useState<{ title: string | null } | null>(
    null,
  );
  const switchErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (switchErrorTimerRef.current) {
        clearTimeout(switchErrorTimerRef.current);
        switchErrorTimerRef.current = null;
      }
    };
  }, []);

  // Live-value refs so handleSelect (kept referentially stable) never reads
  // stale closures without needing to be re-created on every outline/mirror
  // update (which would otherwise thrash the popstate listener effect below).
  const outlineRef = useRef(outline);
  useEffect(() => {
    outlineRef.current = outline;
  }, [outline]);

  // The lesson to roll back to on a failed swap. Set synchronously inside the
  // setCurrentLessonId functional updater below (not read here) so it always
  // reflects the value being REPLACED, immune to rapid repeated selections.
  const previousLessonIdRef = useRef(initialLessonId);
  // Monotonic request id: guards against an in-flight switchLessonAction from
  // an earlier, already-superseded selection resolving after a later one and
  // clobbering state (e.g. a slow B response landing after the user already
  // moved on to C).
  const requestIdRef = useRef(0);

  const handleSelect = useCallback(
    (lessonId: string, opts: { autoPlay: boolean; fromPopState?: boolean }) => {
      setCurrentLessonId((prev) => {
        previousLessonIdRef.current = prev;
        return lessonId;
      });
      // Optimistically assume the new lesson is playable; a coming_soon
      // response (below) re-sets this for the NEW lesson if it isn't.
      setComingSoonLessonId(null);
      setAutoPlayFlag(opts.autoPlay);

      // F15 — a fresh attempt (whichever way it resolves) supersedes any
      // banner left over from a previous failed one.
      setSwitchFailed(null);
      if (switchErrorTimerRef.current) {
        clearTimeout(switchErrorTimerRef.current);
        switchErrorTimerRef.current = null;
      }

      // Warm the mirror with a best-effort entry so the optimistic render
      // has real title/position/chapters data instead of falling back to
      // nothing. Never overwrites an existing (possibly D3-warmed) entry.
      setMirror((prev) => {
        if (prev[lessonId]) return prev;
        const seeded = entryFromOutline(outlineRef.current, lessonId);
        if (!seeded) return prev;
        return { ...prev, [lessonId]: seeded };
      });

      // Shallow-route the URL. Never for a popstate-driven swap — the
      // browser already moved the history stack; pushing again would create
      // a bogus extra entry and break subsequent back/forward.
      if (!opts.fromPopState) {
        window.history.pushState({ lessonId }, "", `/watch/${lessonId}`);
      }

      const requestId = ++requestIdRef.current;

      void switchLessonAction(lessonId).then((result) => {
        // A later selection has already superseded this one — drop the
        // response on the floor rather than clobbering newer state.
        if (requestIdRef.current !== requestId) return;

        if (result.ok) {
          setOutline(result.outline);
          setSummary(result.summary);
          setCourseTotal(result.courseTotal);
          setMirror((prev) => ({
            ...prev,
            [lessonId]: {
              title: result.title,
              initialPositionSeconds: result.initialPositionSeconds,
              chapters: result.chapters,
            },
          }));
          return;
        }

        if (result.reason === "coming_soon") {
          // Render the coming-soon card in place for the lesson the user
          // just selected. Do NOT roll back.
          setComingSoonLessonId(lessonId);
          return;
        }

        // no_access / not_found / error — a slow or failing swap must not
        // strand the UI on a lesson it can't actually play. Roll back to the
        // lesson the viewer was really on, including the URL.
        //
        // REPLACE, don't push: the current history entry is the failing
        // lesson (either the optimistic `pushState` above, or — on a popstate-
        // driven swap — the entry the browser just moved to). Overwriting it
        // with the last-good lesson keeps the failing entry from lingering in
        // the stack. A `pushState` here would instead append a forward entry,
        // so under a PERSISTENT failure each Back would re-select the failing
        // lesson, re-fail, and push the last-good forward again — unbounded
        // history growth and a user who bounces forward every time they hit
        // Back. `requestId` is still current here (guarded above), so no newer
        // navigation has landed and the entry we're replacing is safe to take.
        const prevId = previousLessonIdRef.current;
        setComingSoonLessonId(null);
        setAutoPlayFlag(false);
        setCurrentLessonId(prevId);
        window.history.replaceState({ lessonId: prevId }, "", `/watch/${prevId}`);

        // F15 — surface the failure instead of silently reverting. Resolve
        // the title of the lesson we're staying on from the outline (the
        // mirror may not have a warmed entry for a lesson we're merely
        // returning to).
        const stayTitle = entryFromOutline(outlineRef.current, prevId)?.title ?? null;
        setSwitchFailed({ title: stayTitle });
        switchErrorTimerRef.current = setTimeout(() => {
          setSwitchFailed(null);
          switchErrorTimerRef.current = null;
        }, 6000);
      });
    },
    [],
  );

  // Back/forward. Restores PAUSED at the saved position (autoPlay:false,
  // design decision 6) — resuming mid-lecture on autopilot after the user
  // deliberately navigated back would be surprising. Never pushState here:
  // the browser has already moved the history stack for us. When neither the
  // popped state nor the URL yields a lessonId (the user backed past the
  // entry lesson, e.g. to the course page), do nothing and let the browser's
  // own navigation carry on — there's no in-shell history left to restore.
  useEffect(() => {
    function onPopState(event: PopStateEvent) {
      const state = event.state as { lessonId?: string } | null;
      const lessonId =
        state?.lessonId ?? lessonIdFromPathname(window.location.pathname);
      if (!lessonId) return;
      handleSelect(lessonId, { autoPlay: false, fromPopState: true });
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [handleSelect]);

  // D3 — warm the mirror with the position PlayerCore reports leaving a
  // lesson at (pagehide / hidden / unmount, forwarded verbatim regardless of
  // WHY the lesson is being left). Independent of handleSelect: this fires
  // for the OUTGOING lesson, which by the time it fires may already not be
  // `currentLessonId` anymore.
  const handleCommitPosition = useCallback(
    (lessonId: string, positionSeconds: number) => {
      setMirror((prev) => {
        const entry = prev[lessonId];
        if (!entry || entry.initialPositionSeconds === positionSeconds) return prev;
        return {
          ...prev,
          [lessonId]: { ...entry, initialPositionSeconds: positionSeconds },
        };
      });
    },
    [],
  );

  const handleRequestNext = useCallback(
    (nextLessonId: string) => {
      handleSelect(nextLessonId, { autoPlay: true });
    },
    [handleSelect],
  );

  const handleRailSelect = useCallback(
    (lessonId: string) => {
      handleSelect(lessonId, { autoPlay: true });
    },
    [handleSelect],
  );

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const backLink = (
    <div className="mb-4">
      <Link
        href={`/courses/${courseSlug}`}
        className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <span aria-hidden>←</span>
        <span className="truncate">{courseTitle}</span>
      </Link>
    </div>
  );

  const currentEntry = mirror[currentLessonId];
  const isComingSoon = comingSoonLessonId === currentLessonId;

  const switchFailedAlert = switchFailed && (
    <LessonSwitchAlert
      currentTitle={switchFailed.title}
      onDismiss={() => {
        setSwitchFailed(null);
        if (switchErrorTimerRef.current) {
          clearTimeout(switchErrorTimerRef.current);
          switchErrorTimerRef.current = null;
        }
      }}
    />
  );

  const player = isComingSoon ? (
    <div
      data-testid="watch-shell-coming-soon"
      className="rounded-xl border border-border bg-background p-8 text-center shadow-sm"
    >
      <h1 className="text-xl font-semibold tracking-tight">
        {WATCH_COPY.comingSoonCard.title}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {WATCH_COPY.comingSoonCard.description}
      </p>
    </div>
  ) : (
    <CoursePlayer
      lessonId={currentLessonId}
      name={name}
      email={email}
      maskedId={maskedId}
      seed={seed}
      initialPositionSeconds={currentEntry?.initialPositionSeconds ?? 0}
      // Always recomputed from the live outline mirror (design decision 8) —
      // not read from the per-lesson map — so a refreshed outline (e.g. a
      // lesson going from coming-soon to recorded) is honored immediately.
      nextLessonId={nextRecordedInFlattenedOrder(outline, currentLessonId)}
      chapters={currentEntry?.chapters}
      backHref={`/courses/${courseSlug}`}
      onRequestNext={handleRequestNext}
      onCommitPosition={handleCommitPosition}
      autoPlay={autoPlayFlag}
    />
  );

  if (!showRail) {
    return (
      <div className="mx-auto max-w-3xl">
        {backLink}
        {switchFailedAlert}
        {player}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      {/* backLink/switchFailedAlert render full-width, above the two-column
          row rather than inside the player column. If they lived inside the
          player column (as before), the video's own top edge would sit below
          the rail's top edge by whatever height they occupy -- and that
          height is conditional (switchFailedAlert only renders on a failed
          lesson switch), so the misalignment would come and go. Keeping them
          above BOTH columns means the player and the rail's "Now Playing"
          heading always start at the same y-position, regardless of whether
          the alert is showing. */}
      {backLink}
      {switchFailedAlert}
      <div
        data-testid="watch-shell-columns"
        className="lg:flex lg:items-stretch lg:gap-8"
      >
        <div className="lg:flex-1">{player}</div>
        {/* Decision 5 (height-lock): `lg:items-stretch` above only stretches
          THIS flex item's box to match the player column's height. That
          alone changes nothing visible — `lg:h-full` has to be threaded all
          the way down to the actual scrollable box (OverlayScrollbar's
          viewport) for the stretch to reach anything real, since the
          viewport's `lg:max-h-[calc(100vh-6rem)]` is an independent cap that
          doesn't care about its ancestors' height on its own. See
          overlay-scrollbar.tsx and this file's test suite for the full
          chain. */}
        <div
          data-testid="watch-rail-column"
          className="mt-8 lg:mt-0 lg:h-full lg:w-80 lg:shrink-0"
        >
          <OverlayScrollbar className="lg:sticky lg:top-20 lg:h-full lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <CourseWatchRail
              outline={outline}
              currentLessonId={currentLessonId}
              onSelectLesson={handleRailSelect}
              completedCount={summary.completedCount}
              total={summary.total}
              courseTotal={courseTotal}
            />
          </OverlayScrollbar>
        </div>
      </div>
    </div>
  );
}
