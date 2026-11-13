"use client";

// ChapterTitleDialog — thin title-entry form dialog for capturing a chapter
// at the current playhead position. Wraps the shared Dialog + Input + Button
// primitives; owns only the title text-field state and confirm/cancel wiring.
// The mint endpoint is the real gate on title length/content — this is a
// convenience form, not the source of truth.

import { useEffect, useRef, useState } from "react";

import { Dialog } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { formatTime } from "@/features/player/format-time";

// Client-side hint only — the mint endpoint is the real gate on title length.
const TITLE_MAX = 100;

export interface ChapterTitleDialogProps {
  open: boolean;
  /** The captured playhead second the new chapter will start at. */
  startSeconds: number;
  onConfirm: (title: string) => void;
  onCancel: () => void;
}

function ChapterTitleDialog({ open, startSeconds, onConfirm, onCancel }: ChapterTitleDialogProps) {
  const [title, setTitle] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Blank the field every time the dialog transitions to open, so a reused
  // dialog instance never shows a stale title from a previous chapter.
  // Derived DURING RENDER (React's documented "adjusting state when a prop
  // changes" pattern — comparing against the previous value of `open` held in
  // state, not a ref) rather than in an effect, so the reset lands in the same
  // commit as the transition — no stale-title flash — and calling setState
  // synchronously in an effect body is avoided.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setTitle("");
  }

  useEffect(() => {
    if (!open) return;

    // Dialog (our parent's child) focuses its panel via its own
    // setTimeout(…, 0) effect. React runs child effects before parent
    // effects, so scheduling our focus here — after Dialog's effect has
    // already queued its timer — means our timer fires after Dialog's and
    // wins the race, landing focus on the input instead of the panel.
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 0);

    return () => clearTimeout(focusTimer);
  }, [open]);

  const trimmed = title.trim();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!trimmed) return;
    onConfirm(trimmed);
  }

  return (
    <Dialog open={open} onClose={onCancel} title={`New chapter at ${formatTime(startSeconds)}`}>
      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
        <Input
          ref={inputRef}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Chapter title"
          maxLength={TITLE_MAX}
          autoFocus
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={!trimmed}>
            Confirm
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export { ChapterTitleDialog };
