"use client";

import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/shared/utils/cn";

// ---------------------------------------------------------------------------
// Dialog — generic accessible centered modal.
//
// Reuses the a11y scaffolding proven out in features/player/bottom-sheet.tsx
// (portal to document.body, role="dialog", aria-modal, Escape-to-close,
// Tab focus-trap, save/restore focus, scroll lock) but renders as a simple
// centered modal styled with the shadcn/base design tokens instead of the
// player's bottom-sheet chrome/animation.
// ---------------------------------------------------------------------------

export interface DialogProps {
  /** Whether the dialog is visible. */
  open: boolean;
  /** Called when the user dismisses the dialog (scrim click or Escape). */
  onClose: () => void;
  /**
   * Accessible title for the dialog. Rendered as a visible heading and wired
   * to the dialog's aria-labelledby. Pick this OR labelledBy, not both.
   */
  title?: string;
  /**
   * If you already have a heading element in `children`, pass its id here so
   * the dialog is labelled by it directly (skips rendering the built-in title).
   */
  labelledBy?: string;
  children: React.ReactNode;
}

function Dialog({ open, onClose, title, labelledBy, children }: DialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const savedFocus = useRef<Element | null>(null);
  const savedOverflow = useRef<string>("");

  // Scroll lock + focus save/restore — restored synchronously on close/unmount.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!open) return;

    // Remember who had focus so we can restore it on close.
    savedFocus.current = document.activeElement;

    // Lock scroll — save current value so we can restore it.
    savedOverflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move focus into the dialog.
    const focusTimer = setTimeout(() => panelRef.current?.focus(), 0);

    return () => {
      clearTimeout(focusTimer);

      // Restore scroll lock.
      document.body.style.overflow = savedOverflow.current;

      // Restore focus.
      const trigger = savedFocus.current;
      if (trigger && trigger instanceof HTMLElement && document.body.contains(trigger)) {
        trigger.focus();
      }
      savedFocus.current = null;
    };
  }, [open]);

  // Escape key handler — only while open.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!open) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  // Tab-key focus trap — only while open. Without this, Tab past the last
  // focusable descendant (or Shift+Tab past the first) escapes the dialog
  // into the page behind it, which is unreachable/hidden by the scrim.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!open) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;

      const focusable = panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (e.shiftKey) {
        if (active === first || active === panel) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!open) return null;
  if (typeof document === "undefined") return null;

  const ariaLabelledBy = labelledBy ?? (title ? titleId : undefined);

  const portal = (
    <>
      <div
        data-testid="dialog-scrim"
        className="fixed inset-0 z-50 bg-black/50"
        onClick={onClose}
      />
      <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          ref={panelRef}
          data-slot="dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby={ariaLabelledBy}
          tabIndex={-1}
          className={cn(
            "pointer-events-auto w-full max-w-md rounded-lg border bg-background text-foreground p-6 shadow-lg outline-none"
          )}
          onClick={(e) => e.stopPropagation()}
        >
          {title && !labelledBy && (
            <h2
              id={titleId}
              className="text-lg font-semibold"
            >
              {title}
            </h2>
          )}
          {children}
        </div>
      </div>
    </>
  );

  return createPortal(portal, document.body);
}

export { Dialog };
