"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/shared/utils/cn";

// ---------------------------------------------------------------------------
// BottomSheet — generic accessible bottom-anchored sheet.
//
// Promoted out of features/player/bottom-sheet.tsx: the portal / mount-vs-
// visible slide dance / focus trap / scroll lock / Escape / safe-area inset
// are genuinely reusable machinery. The player's dark chrome (raw hex
// surface, Roboto stack, 14px radius, 360px cap) was NOT promoted — it stays
// in the player's own wrapper around this component, reached via `className`.
// The default skin here is token-based (or absent) on purpose; a second
// consumer (account-footer) supplies its own via the same seam.
//
// features/player/bottom-sheet.tsx must keep working, byte-for-byte test and
// all, as a thin skin + the player's own shell-scrim signal wrapped around
// this component — do not fold player concerns back in here.
// ---------------------------------------------------------------------------

export interface BottomSheetProps {
  /** Whether the sheet is visible. */
  open: boolean;
  /**
   * Called when the user dismisses the sheet in place (scrim click, Escape)
   * or — when `pushHistoryOnOpen` is set — a hardware/gesture Back pops the
   * sheet's own history entry.
   */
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
   * Extra classes for the card, merged over the default skin (`cn`, so a
   * conflicting utility — background, radius, width — wins over the
   * default). This is the seam a consumer's own chrome hangs off of.
   */
  className?: string;
  /**
   * Extra classes for the scrim, merged over its default dim (`cn`, so a
   * conflicting utility — a different background or opacity — wins). Lets a
   * consumer tint or strengthen the dim without forking the component.
   */
  scrimClassName?: string;
  /**
   * Escape hatch for the rare skin value Tailwind utilities can't express as
   * a class (e.g. a font-family stack pinned to a CSS custom property).
   * Applied to the card alongside `className`.
   */
  style?: React.CSSProperties;
  /**
   * Push a synthetic `history` entry while open, so a hardware/gesture Back
   * dismisses the sheet instead of falling through to whatever is behind it.
   * OFF by default — most hosts have nothing else contending for Back. Turn
   * it on when the sheet nests inside a surface that already does its own
   * history work (a drawer, a sidebar): without its own entry, one Back
   * unwinds the *host's* entry instead, closing the host and orphaning the
   * sheet above nothing. See the popstate guard below for the loop it exists
   * to avoid.
   */
  pushHistoryOnOpen?: boolean;
  children: React.ReactNode;
}

// Slide duration — keep in sync with the card's `duration-300` transition. The
// card stays mounted this long after `open` flips false so the close animation
// can play (onTransitionEnd unmounts sooner when the transition actually fires).
const CLOSE_MS = 300;

// Fires a "shell:scrim" CustomEvent on window so a native-injected shell (e.g.
// the Android WebView wrapper) can recolor its status/nav bars to match this
// sheet's scrim. Web stays Capacitor-free — this is a plain DOM event; there
// may be no listener at all (browser tab), which is fine. Promoted verbatim
// from the player sheet: the native shells depend on this exact contract.
function dispatchScrim(active: boolean) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("shell:scrim", { detail: { active } }));
  }
}

export function BottomSheet({
  open,
  onClose,
  title,
  labelledBy,
  className,
  scrimClassName,
  style,
  pushHistoryOnOpen = false,
  children,
}: BottomSheetProps) {
  // `mounted` keeps the portal in the DOM through the slide-OUT after `open`
  // goes false; `visible` drives the translate (true = slid up / shown). Two
  // separate flags are what let the card animate on close instead of vanishing.
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  // Saved state for scroll lock and focus return.
  const savedOverflow = useRef<string>("");
  const savedFocus = useRef<Element | null>(null);

  // Internal heading id for aria-labelledby when we render the built-in title.
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  // Latest onClose without it being an effect dependency. Most call sites
  // pass an inline arrow function, a fresh identity every render; if the
  // history effect below depended on it directly, an unrelated parent
  // re-render while the sheet stays open would re-run the effect and push a
  // second synthetic entry instead of one per open.
  //
  // The write itself lives in its own effect (runs after every render, no
  // deps array) rather than during render: react-hooks/refs disallows ref
  // writes during render, and this one is safe to defer — onCloseRef.current
  // is only ever read later, asynchronously, from the popstate handler
  // registered by the history effect below, never synchronously within the
  // same render that wrote it.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // -------------------------------------------------------------------------
  // Mount + slide state, adjusted DURING RENDER (React's documented "adjust
  // state when a prop changes" pattern) rather than in an effect, to avoid the
  // setState-in-effect cascading-render lint this file honours.
  // -------------------------------------------------------------------------

  // Mount the portal the moment we open. Unmounting waits for the slide-out
  // (driven by onTransitionEnd / the fallback timer below).
  if (open && !mounted) {
    setMounted(true);
  }
  // Start the slide-out the moment we close.
  if (!open && visible) {
    setVisible(false);
  }

  // -------------------------------------------------------------------------
  // Side effects — only run in a browser (guard for SSR safety).
  // -------------------------------------------------------------------------

  // Slide IN: once mounted + open, flip `visible` on the next frame so the CSS
  // transition plays from translate-y-full → 0. setState lives in the rAF
  // callback, not the effect body, so the lint stays satisfied.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!open) return;
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, [open]);

  // Unmount after the slide-OUT. onTransitionEnd unmounts as soon as the slide
  // finishes; this timer is the fallback for when no transition runs (e.g.
  // prefers-reduced-motion). setState lives in the timer callback.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (open || !mounted) return;
    const t = setTimeout(() => setMounted(false), CLOSE_MS);
    return () => clearTimeout(t);
  }, [open, mounted]);

  // Scroll lock + focus management — restored synchronously when open→false.
  // Also the on-open/on-close seam for the shell scrim signal: the cleanup
  // below runs on close AND on unmount-while-open, which is exactly the
  // "active:false" contract the native shell listener needs.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!open) return;

    // Tell a native-injected shell listener the scrim is now showing.
    dispatchScrim(true);

    // Remember who had focus so we can restore it on close.
    savedFocus.current = document.activeElement;

    // Lock scroll — save current value so we can restore it.
    savedOverflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move focus into the dialog.
    const focusTimer = setTimeout(() => dialogRef.current?.focus(), 0);

    return () => {
      clearTimeout(focusTimer);

      // Tell the shell the scrim is gone (close or unmount-while-open).
      dispatchScrim(false);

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
      const dialog = dialogRef.current;
      if (!dialog) return;

      const focusable = dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (e.shiftKey) {
        if (active === first || active === dialog) {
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

  // 8a — opt-in synthetic history entry. `poppedByUs` is the loop guard: a
  // hardware/gesture Back fires popstate, which closes the sheet via
  // onClose; without this flag, `open` flipping to false would run this same
  // effect's cleanup, which would call history.back() AGAIN, firing another
  // popstate, forever. An in-place dismiss (Escape/scrim) never sees a
  // popstate, so the flag is still false when the cleanup runs — that's the
  // path that actually needs to pop the entry we pushed.
  const poppedByUs = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!pushHistoryOnOpen) return;
    if (!open) return;

    window.history.pushState({ sheet: true }, "");
    poppedByUs.current = false;

    function handlePopState() {
      poppedByUs.current = true;
      onCloseRef.current();
    }
    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
      if (!poppedByUs.current) {
        window.history.back();
      }
    };
  }, [open, pushHistoryOnOpen]);

  // Don't render on the server, or once the close animation has finished.
  if (typeof document === "undefined") return null;
  if (!mounted) return null;

  // Determine aria-labelledby: prefer explicit labelledBy, then built-in title.
  const ariaLabelledBy = labelledBy ?? (title ? titleId : undefined);

  const portal = (
    <>
      {/* Scrim — full-screen dim; click dismisses the sheet. Opacity is bound to
          the same `visible` flag (and same duration/easing) as the card, so the
          dim fades in with the slide-up and out with the slide-down in lockstep. */}
      <div
        data-testid="sheet-scrim"
        className={cn(
          "fixed inset-0 z-[60] bg-black/30",
          "transition-opacity duration-300 ease-out",
          visible ? "opacity-100" : "opacity-0",
          scrimClassName,
        )}
        onClick={onClose}
      />

      {/* Positioning layer: pins to the viewport bottom and centres the card.
          The bottom margin clears the safe-area inset. */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[70] flex justify-center px-3"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
      >
        {/* Default skin is token-based (border/bg-background/rounded-lg) —
            NOT a design decision in its own right, just a neutral surface a
            caller's className is expected to override wholesale. */}
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={ariaLabelledBy}
          tabIndex={-1}
          className={cn(
            "pointer-events-auto w-full max-w-sm overflow-hidden rounded-lg border bg-background text-foreground",
            "shadow-lg",
            "transition-transform duration-300 ease-out",
            visible ? "translate-y-0" : "translate-y-full",
            "outline-none",
            className,
          )}
          style={style}
          // The slide-OUT just finished — unmount now (the CLOSE_MS timer is the
          // backstop; its effect cleanup clears it once `mounted` flips). Guard
          // on !open so the slide-IN transition is ignored.
          onTransitionEnd={() => {
            if (!open) setMounted(false);
          }}
          // Stop clicks inside the card from bubbling to the scrim.
          onClick={(e) => e.stopPropagation()}
        >
          {/* Visually-hidden title heading (when title prop is provided) */}
          {title && !labelledBy && (
            <h2
              id={titleId}
              className="sr-only"
            >
              {title}
            </h2>
          )}

          {/* Card body — children supply their own padding. */}
          {children}
        </div>
      </div>
    </>
  );

  return createPortal(portal, document.body);
}
