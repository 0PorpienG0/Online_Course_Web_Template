"use client";

/**
 * Kebab (⋮) trigger + dropdown menu. Promoted from the tree-row kit board
 * (`kit/tree-row/_variants/kebab-menu.tsx`, v2's mechanism) once it got its
 * first real production consumer — the "2+ consumers" promotion rule.
 *
 * The trigger's own click stops propagation: `KebabMenu` is designed to be
 * nested inside other clickable regions (e.g. a whole-row collapse trigger
 * in `SectionCollapse`'s `header`), and opening/closing the menu must never
 * also fire an ancestor's click handler. This guarantee lives on the
 * primitive itself so every future consumer that nests `KebabMenu` inside a
 * clickable ancestor gets it for free, without having to remember to wire it
 * per call site.
 *
 * The `role="menu"` panel carries the same stop-propagation guard, PLUS
 * auto-close: any click inside the panel (i.e. on a `MenuItemButton`) stops
 * there and closes the menu. React fires the clicked item's own `onClick`
 * first (target phase), then this panel handler on the bubble — so the
 * sequence is [item's real action] → [menu closes] → [the click never
 * reaches a further ancestor, e.g. a `SectionCollapse` band]. This is wired
 * once here rather than per `MenuItemButton` call site.
 *
 * `disabled` (production addition, not part of the original kit-board
 * promotion) disables the trigger itself, gating the whole menu at once —
 * the shape production needed to preserve `CourseTreeEditor`'s per-node
 * pending-disable guarantee once rename/delete moved off standalone buttons
 * and into menu items (which don't carry their own disabled state).
 *
 * Outside-click also closes the menu: a `document`-level `mousedown`
 * listener is attached only while `open` is true (and torn down on close/
 * unmount), and closes whenever the event target falls outside the root
 * `<div>` that wraps both the trigger and the panel. It runs on `mousedown`
 * rather than `click` so it settles before a `click` on the trigger fires —
 * that ordering is what keeps the trigger's own toggle a single
 * open→closed transition instead of a close-then-reopen double-fire.
 */

import { useEffect, useRef, useState } from "react";
import { MoreVertical } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

export function KebabMenu({
  label,
  children,
  disabled = false,
}: {
  label: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        <MoreVertical aria-hidden className="size-4" />
      </Button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-10 mt-1 min-w-44 space-y-0.5 rounded-lg border border-border bg-card p-1 shadow-md motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-[180ms]"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function MenuItemButton({
  ariaLabel,
  destructive,
  onClick,
  children,
}: {
  ariaLabel: string;
  destructive?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      role="menuitem"
      variant="ghost"
      size="sm"
      aria-label={ariaLabel}
      onClick={onClick}
      className={cn("w-full justify-start", destructive && "text-destructive hover:text-destructive")}
    >
      {children}
    </Button>
  );
}
