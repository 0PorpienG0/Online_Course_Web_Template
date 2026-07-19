"use client";

import type { ReactNode } from "react";

import { BottomSheet as SharedBottomSheet } from "@/shared/ui/bottom-sheet";
import { panelSurfaceClassName, type SheetVariant } from "./panel-surface";

// ---------------------------------------------------------------------------
// BottomSheet — the player's dark-chrome skin over shared/ui's BottomSheet.
//
// The machinery — portal, mount-vs-visible slide dance, scroll lock, focus
// trap, Escape, safe-area inset, AND the "shell:scrim" native-shell signal —
// now all live in shared/ui/bottom-sheet.tsx. What stays here is only the
// player's own look: the --player-* token tier (globals.css), because the
// player chrome is its own always-on-dark world, independent of the
// light/dark theme toggle that answers to DESIGN.md everywhere else.
//
// The card's surface recipe (radius/fill/border/blur/shadow) is NOT owned by
// this file — it's read from panel-surface.ts's `panelSurfaceClassName`, the
// single source of truth shared with control-bar.tsx's anchored popover, so
// the two rendering paths can never silently drift apart again.
//
// This file's own test (bottom-sheet.test.tsx) is the guardrail the
// promotion was built around: it must keep passing untouched.
// ---------------------------------------------------------------------------

export interface BottomSheetProps {
  /** Whether the sheet is visible. */
  open: boolean;
  /** Called when the user dismisses the sheet (scrim click or Escape). */
  onClose: () => void;
  /**
   * Accessible title for the dialog. Rendered as a visually-hidden heading and
   * wired to the dialog's aria-labelledby. Pick this OR labelledBy, not both.
   */
  title?: string;
  /**
   * If you already have a heading element in `children`, pass its id here so
   * the dialog is labelled by it directly (skips rendering the built-in title).
   */
  labelledBy?: string;
  /**
   * Which panel-surface recipe to render (see panel-surface.ts). Defaults to
   * "v1" (the shipped flat-quiet look) so existing call sites that don't pass
   * this are unaffected.
   */
  variant?: SheetVariant;
  children: ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  labelledBy,
  variant = "v1",
  children,
}: BottomSheetProps) {
  return (
    <SharedBottomSheet
      open={open}
      onClose={onClose}
      title={title}
      labelledBy={labelledBy}
      // pushHistoryOnOpen deliberately left at its default (off): this sheet
      // ships today with no history behaviour, and giving it one here would
      // be a silent, unauthorised change to shipped player behaviour.
      scrimClassName="bg-player-scrim/30"
      className={[
        // Inset card sizing — width-capped; the surface recipe itself (radius,
        // fill, border, blur, shadow) comes from panel-surface.ts.
        "max-w-[360px]",
        panelSurfaceClassName(variant),
      ].join(" ")}
      // The sheet portals to document.body, escaping the player subtree that
      // sets the chrome font — so re-apply the same Roboto stack here (the
      // --font-roboto var is registered on <html>, so it resolves globally)
      // to match the popover exactly.
      style={{ fontFamily: "var(--font-roboto), 'Segoe UI', Arial, sans-serif" }}
    >
      {children}
    </SharedBottomSheet>
  );
}
