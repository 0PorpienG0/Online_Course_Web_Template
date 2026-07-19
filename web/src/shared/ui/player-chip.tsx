"use client";

// PlayerChip — the shared "quiet chip" primitive for the always-dark player
// chrome (Phase 5 / player-watch-redesign grill Q6, LOCKED — see
// player-watch-redesign-grilled-decisions.md in project memory).
//
// Promoted from THREE independent copies of the exact same recipe
// (`border-white/10 bg-black/40 ... backdrop-blur`, small rounded chip,
// `text-[11px] font-medium text-white/70`) that had drifted apart across
// features/video-protect/watch-budget-chip.tsx and two inline blocks in
// features/player/player-core.tsx (the F21 save-failure chip and the Fix-2
// "tap to unmute" chip). All three now render through here — a fourth
// consumer gets this shell for free instead of a fourth copy-paste.
//
// Two interaction modes, matching the 3 real call sites exactly:
//   - passive (default) — a `role="status"` `<div>`, pointer-events-none,
//     display-only. WatchBudgetChip + the save-failure chip.
//   - interactive — a real `<button type="button">`, pointer-events-auto,
//     with a working onClick and a hover state. The "tap to unmute" chip.
//     It keeps the SAME role="status"/aria-live="polite" pattern as the
//     passive chips — that was the pre-existing (slightly unusual) contract
//     on that one chip, preserved exactly on migration, not invented here.
//
// Position is deliberately NOT a prop: each of the 3 call sites needs a
// different corner (and a different pseudo-fullscreen adjustment — see each
// call site's own comment), so positioning (the `absolute` inset utilities)
// stays the caller's job via `className`, same as before this component
// existed. `z-[5]` IS baked in here since every current (and any future)
// consumer shares the same stacking requirement: strictly below the
// watermark (z-10, forensic — must never be occluded).
//
// `variant` is the ?chipVariant=v1|v2|v3 design exploration on the real
// /watch/[lessonId] route — read ONCE via useSearchParams in player-core.tsx
// and threaded down as a prop (mirrors panel-surface.ts's ?sheetVariant=
// convention). This file has no knowledge of the URL itself. All three
// variants stay inside the --player-* token tier (globals.css) — no hex
// literals, no bare black/white fills (the very thing this promotion
// tokenizes away).

import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

export type PlayerChipVariant = "v1" | "v2" | "v3";

const PLAYER_CHIP_VARIANTS: readonly PlayerChipVariant[] = ["v1", "v2", "v3"];

/**
 * Reads the `?chipVariant=` query value, defaulting to "v1" for an absent or
 * unrecognized value (never throws on garbage input) — mirrors
 * panel-surface.ts's `resolveSheetVariant`.
 */
export function resolvePlayerChipVariant(
  raw: string | null | undefined,
): PlayerChipVariant {
  return (PLAYER_CHIP_VARIANTS as readonly string[]).includes(raw ?? "")
    ? (raw as PlayerChipVariant)
    : "v1";
}

// v1 "Hairline Glass" — the original recipe, tokenized 1:1: a translucent
//    scrim, a real backdrop blur, and a hairline border. Quiet, recedes into
//    the video like a subtitle. Text-only.
// v2 "Solid Label"    — an opaque --player-surface panel: no border, no
//    blur, full pill radius, a soft drop shadow for lift, brighter ink.
//    Reads as a deliberate UI label sitting ON the frame rather than glass
//    floating over the picture. Text-only.
// v3 "Bordered Tag"   — no blur, a tighter/crisper corner radius (a tag, not
//    a pill), a heavier hairline border, and the icon slot switched on.
//    Reads as a small status/alert tag rather than either of the above.
const SHELL_CLASS: Record<PlayerChipVariant, string> = {
  v1: "rounded-md border border-player-border bg-player-scrim/40 backdrop-blur",
  v2: "rounded-full bg-player-surface/95 shadow-[0_4px_16px_rgba(0,0,0,0.35)]",
  v3: "rounded-sm border border-player-border bg-player-scrim/70",
};

const TEXT_CLASS: Record<PlayerChipVariant, string> = {
  v1: "text-player-ink-muted",
  v2: "text-player-ink",
  v3: "text-player-ink-muted",
};

// Only applied when `interactive` — the passive chips never show hover.
const INTERACTIVE_HOVER_CLASS: Record<PlayerChipVariant, string> = {
  v1: "hover:bg-player-scrim/60",
  v2: "hover:bg-[color-mix(in_oklch,var(--player-surface),white_12%)]",
  v3: "hover:bg-player-scrim/90",
};

// v3 is the one variant that turns the icon slot on (see module comment).
// v1/v2 stay text-only even when a caller passes an `icon` — the icon is an
// axis of the VARIANT, not a per-call-site choice.
const SHOWS_ICON: Record<PlayerChipVariant, boolean> = {
  v1: false,
  v2: false,
  v3: true,
};

interface PlayerChipBaseProps {
  children: ReactNode;
  variant?: PlayerChipVariant;
  /** Optional leading icon; only rendered for variants that turn it on (v3). */
  icon?: ReactNode;
  className?: string;
  "data-testid"?: string;
}

interface PlayerChipPassiveProps extends PlayerChipBaseProps {
  interactive?: false;
}

interface PlayerChipInteractiveProps extends PlayerChipBaseProps {
  interactive: true;
  onClick: () => void;
}

export type PlayerChipProps = PlayerChipPassiveProps | PlayerChipInteractiveProps;

/**
 * The shared quiet-chip shell. Passive by default (a `role="status"` div,
 * pointer-events-none, display-only); pass `interactive` for a real,
 * clickable `<button>` (still role="status"/aria-live="polite").
 */
export function PlayerChip(props: PlayerChipProps) {
  const {
    children,
    variant = "v1",
    icon,
    className,
    "data-testid": dataTestId,
  } = props;

  const shellClassName = cn(
    "z-[5] px-2.5 py-1 text-[11px] font-medium transition-colors",
    SHELL_CLASS[variant],
    TEXT_CLASS[variant],
    props.interactive
      ? cn("pointer-events-auto", INTERACTIVE_HOVER_CLASS[variant])
      : "pointer-events-none",
    className,
  );

  const content = (
    <>
      {icon && SHOWS_ICON[variant] ? (
        <span aria-hidden className="mr-1.5 inline-flex shrink-0 items-center">
          {icon}
        </span>
      ) : null}
      {children}
    </>
  );

  if (props.interactive) {
    return (
      <button
        type="button"
        data-testid={dataTestId}
        role="status"
        aria-live="polite"
        onClick={props.onClick}
        className={shellClassName}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      data-testid={dataTestId}
      role="status"
      aria-live="polite"
      className={shellClassName}
    >
      {content}
    </div>
  );
}
