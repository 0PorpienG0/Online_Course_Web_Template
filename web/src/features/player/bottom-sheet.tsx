"use client";

import type { ReactNode } from "react";

import { BottomSheet as SharedBottomSheet } from "@/shared/ui/bottom-sheet";

// ---------------------------------------------------------------------------
// BottomSheet — the player's dark-chrome skin over shared/ui's BottomSheet.
//
// The machinery — portal, mount-vs-visible slide dance, scroll lock, focus
// trap, Escape, safe-area inset, AND the "shell:scrim" native-shell signal —
// now all live in shared/ui/bottom-sheet.tsx. What stays here is only the
// player's own look: raw hex outside the design system, on purpose, because
// the player chrome is its own dark world that doesn't answer to DESIGN.md.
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
  children: ReactNode;
}

export function BottomSheet({ open, onClose, title, labelledBy, children }: BottomSheetProps) {
  return (
    <SharedBottomSheet
      open={open}
      onClose={onClose}
      title={title}
      labelledBy={labelledBy}
      // pushHistoryOnOpen deliberately left at its default (off): this sheet
      // ships today with no history behaviour, and giving it one here would
      // be a silent, unauthorised change to shipped player behaviour.
      scrimClassName="bg-black/30"
      className={[
        // Inset card — matches the popover surface (all four corners rounded,
        // width-capped).
        "max-w-[360px]",
        "rounded-[14px]",
        "bg-[#181c24]/80 text-[#f4f5f7]",
        "border-none",
        "shadow-[0_16px_50px_rgba(0,0,0,0.5)]",
        "select-none",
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
