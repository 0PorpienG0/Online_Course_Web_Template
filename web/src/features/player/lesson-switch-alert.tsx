"use client";

// F15 — silent failed lesson switch.
//
// A tiny, self-contained inline alert shown above the player when a lesson
// switch fails (no_access / not_found / error) and WatchShell has rolled the
// viewer back to the lesson they were actually on. Deliberately bespoke:
// there is no app-wide toast system in this codebase yet, and this is not
// the batch to build one. Kept presentational/stateless so a future toast
// batch can absorb it wholesale — all it needs is a title and a dismiss
// callback.

import { WATCH_COPY } from "./watch-copy";

export interface LessonSwitchAlertProps {
  /** Title of the lesson we stayed on. Null → generic wording. */
  currentTitle: string | null;
  onDismiss: () => void;
}

export function LessonSwitchAlert({ currentTitle, onDismiss }: LessonSwitchAlertProps) {
  return (
    <div
      role="alert"
      className="mb-4 flex items-start justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <p>
        {currentTitle ? (
          <>
            {WATCH_COPY.switchAlert.failedPrefix}{" "}
            <span className="font-medium">&ldquo;{currentTitle}&rdquo;</span>
          </>
        ) : (
          <>{WATCH_COPY.switchAlert.failedGeneric}</>
        )}
      </p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={WATCH_COPY.switchAlert.dismiss}
        className="shrink-0 text-destructive/70 transition-colors hover:text-destructive"
      >
        ×
      </button>
    </div>
  );
}
