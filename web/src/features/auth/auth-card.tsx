import type { ReactNode } from "react";

import { cn } from "@/shared/utils/cn";

// The sign-in card's container chrome, extracted out of auth-form.tsx so its
// surrounding chrome (border/background/shadow/padding) can vary independent
// of content via the `frame` prop. Content rhythm (`space-y-6`) is identical
// across all frames.
//
// "bordered" is the default recipe every current caller uses.
//
// Auth relight decision 2 (grow the card on both axes): padding grew from
// the original p-8 (32px, DESIGN's "xl" step) to p-10/sm:p-12 (40px mobile,
// 48px "2xl" step from sm: up) — a roomier card, not just a wider box around
// the same cramped content.
//
// Width is NOT hardcoded here: different callers need different widths (the
// sign-in card and the change-password card both use max-w-lg, but a future
// caller might not), so that lives in the caller-supplied `className`.
//
// The round-2/round-3 auth panel review board's "glass" frame (only ever
// rendered inside the now-deleted dark-glass "swing" panels — see the
// deleted board-params.ts for that history) was rejected wholesale and
// deleted along with those panels.
type CardFrame = "bordered" | "borderless" | "filled";

const FRAME_CLASSES: Record<CardFrame, string> = {
  bordered: "rounded-xl border border-border bg-background p-10 shadow-sm sm:p-12",
  // No border, no shadow, no background fill — the content sits directly
  // against the page background the light column (AuthShell) already
  // provides. Minimal padding since there's no visual container giving it
  // room; a little breathing room around the edges still reads better than
  // zero.
  borderless: "p-2",
  // Subtle tint, no border, no shadow — a flat filled panel rather than a
  // bordered card. bg-muted/60 (not full-strength bg-muted) so the tint
  // reads as a soft panel rather than competing with the page background.
  filled: "rounded-xl bg-muted/60 p-8",
};

interface AuthCardProps {
  frame?: CardFrame;
  className?: string;
  children: ReactNode;
}

export function AuthCard({ frame = "bordered", className, children }: AuthCardProps) {
  // `w-full` (not `max-w-*`) lives here rather than in the frame table: every
  // caller sits inside a centered flex column (AuthShell) that shrink-to-fits
  // without it, regardless of which frame is picked. Max-width is the part
  // that varies per caller, so that stays in `className`.
  return (
    <div className={cn("w-full space-y-6", FRAME_CLASSES[frame], className)}>{children}</div>
  );
}
