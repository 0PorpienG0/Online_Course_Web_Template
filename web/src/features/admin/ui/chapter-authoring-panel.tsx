"use client";

// T6 (PR-B) — ChapterAuthoringPanel: the optimistic marker-list surface that
// owns chapter CRUD for one lesson and drives the lean T5 authoring player.
//
// Optimistic + rollback + per-item pending, mirroring course-tree-editor.tsx's
// idiom: every mutation patches a local `useState` mirror of the chapter list
// instantly, fires the matching PR-A server action, and on `{ok:false}` (or a
// throw) rolls the mirror back to the pre-edit snapshot and surfaces the
// friendly reason inline. Success keeps the optimistic list (no refresh) — for
// create it swaps the temp id for the real one in place.
//
// The player (chapter-authoring-player.tsx, T5) is deliberately minimal: it
// exposes only `onCapture(startSeconds)` (floored playhead on the Capture
// button) and takes `chapters` for the WYSIWYG segmented rail. It forwards no
// ref and no seek/currentTime out, so "move to current playhead" and "jump to"
// read/seek the underlying <video> via a DOM query on the wrapper (best-effort,
// non-invasive — the T5 player is a consumed dependency we must not modify).

import { useMemo, useRef, useState } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  createChapterAction,
  updateChapterTitleAction,
  moveChapterAction,
  deleteChapterAction,
} from "@/features/admin/chapters";
import { dbChaptersToProps, normalizeChapters } from "@/features/player/chapters";
import { formatTime } from "@/features/player/format-time";
import { ChapterAuthoringPlayer } from "./chapter-authoring-player";
import { ChapterTitleDialog } from "./chapter-title-dialog";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A chapter row as this panel tracks it (id + start + title). */
export interface AuthorChapter {
  id: string;
  startSeconds: number;
  title: string;
}

export interface ChapterAuthoringPanelProps {
  lessonId: string;
  /** Authoritative lesson duration (DB durationSeconds); 0 when unknown. Only
   *  feeds the WYSIWYG rail's normalizeChapters — the server owns the real
   *  out-of-range gate. */
  durationSeconds: number;
  initialChapters: AuthorChapter[];
}

// ER4 — friendly copy for the reasons the four actions can return.
const REASON_COPY: Record<string, string> = {
  duplicate_second: "A chapter already exists at that second",
  title_too_long: "Title too long (max 100)",
  empty_title: "Title required",
  out_of_range: "That time is outside the video",
  not_found: "That chapter no longer exists — refresh and try again.",
  not_staff: "You don’t have permission to manage this course.",
  not_owner: "You can only manage courses you teach.",
  admin_only: "Admins only.",
  unauthorized: "You’ve been logged out.",
};

function reasonText(reason: string): string {
  return REASON_COPY[reason] ?? "Something went wrong. Refresh and try again.";
}

/** D10 client hint — the server is the real gate. */
const TITLE_MAX = 100;

// Deterministic temp ids for optimistic create (module-level counter, no
// crypto dependency — matches course-tree-editor's nextTempId). The prefix
// can't collide with a real DB cuid.
let tempIdCounter = 0;
function nextTempId(): string {
  tempIdCounter += 1;
  return `__tmp_chapter_${tempIdCounter}`;
}

function sortChapters(chapters: AuthorChapter[]): AuthorChapter[] {
  return [...chapters].sort((a, b) => a.startSeconds - b.startSeconds);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ChapterAuthoringPanel({
  lessonId,
  durationSeconds,
  initialChapters,
}: ChapterAuthoringPanelProps): React.JSX.Element {
  const [chapters, setChapters] = useState<AuthorChapter[]>(() =>
    sortChapters(initialChapters),
  );
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [captureSecond, setCaptureSecond] = useState<number | null>(null);

  // Wrapper around the T5 player — the only handle we have on its <video>, used
  // for read-playhead (move) and seek (jump). Best-effort by design.
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Remembers whether the video was playing at the moment Capture was
  // clicked, so the dialog can resume playback on close (Confirm or Cancel)
  // instead of leaving it paused.
  const wasPlayingRef = useRef(false);

  // Duration-resolved chapters for the WYSIWYG rail. normalizeChapters returns
  // [] for <2 usable chapters (or an unknown duration), so the rail hides
  // exactly as it does on the student watch page.
  const railChapters = useMemo(
    () => normalizeChapters(dbChaptersToProps(chapters), durationSeconds),
    [chapters, durationSeconds],
  );

  function setPendingId(id: string) {
    setPending((p) => ({ ...p, [id]: true }));
  }
  function clearPendingId(id: string) {
    setPending((p) => {
      const next = { ...p };
      delete next[id];
      return next;
    });
  }

  function getVideo(): HTMLVideoElement | null {
    return wrapperRef.current?.querySelector("video") ?? null;
  }
  function readPlayhead(): number | null {
    const video = getVideo();
    if (!video) return null;
    return Math.floor(video.currentTime);
  }
  function seekTo(startSeconds: number) {
    const video = getVideo();
    if (!video) return;
    try {
      video.currentTime = startSeconds;
    } catch {
      // Best-effort — some environments reject a direct currentTime write.
    }
  }
  function pauseVideo() {
    const video = getVideo();
    if (!video) return;
    try {
      video.pause();
    } catch {
      // Best-effort — some environments reject a direct pause() call.
    }
  }
  function playVideo() {
    const video = getVideo();
    if (!video) return;
    try {
      const p = video.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {
      // Best-effort — some environments reject/don't implement play().
    }
  }

  // -------------------------------------------------------------------------
  // Create — the Capture button opens a title dialog (pausing the video); the
  // chapter row is only inserted (optimistically) once the user confirms a
  // title. Cancel creates nothing.
  // -------------------------------------------------------------------------
  function openCaptureDialog(startSeconds: number) {
    const second = Math.floor(startSeconds);
    setMessage(null);
    const video = getVideo();
    wasPlayingRef.current = !!video && !video.paused;
    pauseVideo();
    setCaptureSecond(second);
  }

  // Resumes playback if the video was playing when Capture was clicked, then
  // resets the flag so it can't leak into a later capture.
  function resumeVideoIfWasPlaying() {
    if (wasPlayingRef.current) playVideo();
    wasPlayingRef.current = false;
  }

  async function handleCapture(startSeconds: number, title: string) {
    const tempId = nextTempId();
    setMessage(null);
    setChapters((cs) => sortChapters([...cs, { id: tempId, startSeconds, title }]));
    setPendingId(tempId);
    try {
      const res = await createChapterAction({ lessonId, startSeconds, title });
      if (res.ok) {
        setChapters((cs) =>
          cs.map((c) => (c.id === tempId ? { ...c, id: res.chapterId } : c)),
        );
      } else {
        setChapters((cs) => cs.filter((c) => c.id !== tempId));
        setMessage(reasonText(res.reason));
      }
    } catch {
      setChapters((cs) => cs.filter((c) => c.id !== tempId));
      setMessage("Something went wrong. Refresh and try again.");
    } finally {
      clearPendingId(tempId);
    }
  }

  // -------------------------------------------------------------------------
  // Edit title — optimistic patch, rollback on refusal.
  // -------------------------------------------------------------------------
  function startEdit(chapter: AuthorChapter) {
    setMessage(null);
    setEditingId(chapter.id);
    setEditingTitle(chapter.title);
  }

  async function submitEdit(e: React.FormEvent, id: string) {
    e.preventDefault();
    const title = editingTitle.trim();
    // Rollback is item-local (restore just this chapter's prior title) so a
    // concurrent optimistic edit on another row is never clobbered.
    const prevTitle = chapters.find((c) => c.id === id)?.title;
    setMessage(null);
    setChapters((cs) => cs.map((c) => (c.id === id ? { ...c, title } : c)));
    setEditingId(null);
    setPendingId(id);
    const rollback = () =>
      setChapters((cs) =>
        prevTitle === undefined
          ? cs
          : cs.map((c) => (c.id === id ? { ...c, title: prevTitle } : c)),
      );
    try {
      const res = await updateChapterTitleAction({ chapterId: id, title });
      if (!res.ok) {
        rollback();
        setMessage(reasonText(res.reason));
      }
    } catch {
      rollback();
      setMessage("Something went wrong. Refresh and try again.");
    } finally {
      clearPendingId(id);
    }
  }

  // -------------------------------------------------------------------------
  // Move to current playhead — optimistic re-sort, rollback on collision.
  // -------------------------------------------------------------------------
  async function handleMove(id: string) {
    const startSeconds = readPlayhead();
    if (startSeconds === null) return;
    // Item-local rollback (restore just this chapter's prior startSeconds +
    // re-sort) so a concurrent optimistic change on another row survives.
    const prevStart = chapters.find((c) => c.id === id)?.startSeconds;
    setMessage(null);
    setChapters((cs) =>
      sortChapters(cs.map((c) => (c.id === id ? { ...c, startSeconds } : c))),
    );
    setPendingId(id);
    const rollback = () =>
      setChapters((cs) =>
        prevStart === undefined
          ? cs
          : sortChapters(
              cs.map((c) => (c.id === id ? { ...c, startSeconds: prevStart } : c)),
            ),
      );
    try {
      const res = await moveChapterAction({ chapterId: id, startSeconds });
      if (!res.ok) {
        rollback();
        setMessage(reasonText(res.reason));
      }
    } catch {
      rollback();
      setMessage("Something went wrong. Refresh and try again.");
    } finally {
      clearPendingId(id);
    }
  }

  // -------------------------------------------------------------------------
  // Jump — seek the player to the chapter start (best-effort) + highlight.
  // -------------------------------------------------------------------------
  function handleJump(chapter: AuthorChapter) {
    setSelectedId(chapter.id);
    seekTo(chapter.startSeconds);
  }

  // -------------------------------------------------------------------------
  // Delete — optimistic removal, rollback on refusal.
  // -------------------------------------------------------------------------
  async function handleDelete(id: string) {
    // Item-local rollback (re-insert just this chapter, sorted) so a concurrent
    // optimistic change on another row is not reverted by the restore.
    const removed = chapters.find((c) => c.id === id);
    setMessage(null);
    setChapters((cs) => cs.filter((c) => c.id !== id));
    setPendingId(id);
    const rollback = () =>
      setChapters((cs) =>
        removed === undefined || cs.some((c) => c.id === id)
          ? cs
          : sortChapters([...cs, removed]),
      );
    try {
      const res = await deleteChapterAction({ chapterId: id });
      if (!res.ok) {
        rollback();
        setMessage(reasonText(res.reason));
      }
    } catch {
      rollback();
      setMessage("Something went wrong. Refresh and try again.");
    } finally {
      clearPendingId(id);
    }
  }

  return (
    <div className="space-y-6">
      <div ref={wrapperRef}>
        <ChapterAuthoringPlayer
          lessonId={lessonId}
          onCapture={(startSeconds) => openCaptureDialog(startSeconds)}
          chapters={railChapters}
        />
      </div>

      <ChapterTitleDialog
        open={captureSecond !== null}
        startSeconds={captureSecond ?? 0}
        onConfirm={(title) => {
          const s = captureSecond;
          setCaptureSecond(null);
          resumeVideoIfWasPlaying();
          if (s !== null) void handleCapture(s, title);
        }}
        onCancel={() => {
          setCaptureSecond(null);
          resumeVideoIfWasPlaying();
        }}
      />

      <div className="space-y-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Chapters</h2>
          <p className="text-sm text-muted-foreground">
            Scrub the video, then Capture to add a marker at the playhead. Two or
            more chapters show a segmented rail — the same one students see.
          </p>
        </div>

        {message && (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        )}

        {chapters.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No chapters yet — capture one from the player above.
          </p>
        ) : (
          <ul className="space-y-2" data-testid="chapter-list">
            {chapters.map((chapter) => {
              const isEditing = editingId === chapter.id;
              const isPending = !!pending[chapter.id];
              const isSelected = selectedId === chapter.id;
              return (
                <li
                  key={chapter.id}
                  data-testid="chapter-row"
                  aria-current={isSelected ? "true" : undefined}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                    isSelected ? "border-primary bg-primary/5" : "border-border/60"
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => void submitEdit(e, chapter.id)}
                      className="flex min-w-0 flex-1 items-center gap-2"
                    >
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {formatTime(chapter.startSeconds)}
                      </span>
                      <Input
                        aria-label={`Chapter title for ${chapter.title}`}
                        value={editingTitle}
                        maxLength={TITLE_MAX}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        className="min-w-0"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        disabled={isPending || editingTitle.trim() === ""}
                      >
                        Save
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </Button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        aria-label={`Jump to ${chapter.title}`}
                        onClick={() => handleJump(chapter)}
                        className="flex min-w-0 items-center gap-2 text-left"
                      >
                        <span className="shrink-0 font-mono text-xs text-muted-foreground">
                          {formatTime(chapter.startSeconds)}
                        </span>
                        <span className="min-w-0 break-words text-sm">
                          {chapter.title}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Move ${chapter.title} to current time`}
                          disabled={isPending}
                          onClick={() => void handleMove(chapter.id)}
                        >
                          Move here
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Edit title for ${chapter.title}`}
                          disabled={isPending}
                          onClick={() => startEdit(chapter)}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          aria-label={`Delete chapter ${chapter.title}`}
                          disabled={isPending}
                          onClick={() => void handleDelete(chapter.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
