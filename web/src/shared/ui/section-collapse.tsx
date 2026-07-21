"use client";

/**
 * Per-section collapse/expand control — promoted from the tree-row kit
 * board's V4 direction (`kit/tree-row/_variants/section-collapse.tsx`) once
 * it got its first real production consumer.
 *
 * Real height animation via the CSS grid-rows trick (not max-height, not a
 * JS-measured height): the wrapper transitions `grid-template-rows` between
 * `1fr` (open) and `0fr` (closed); its child is an `overflow-hidden` div
 * holding the actual content, which is how you animate to/from `height:
 * auto` in pure CSS.
 *
 * Click contract (LOCKED — "clicking anywhere on the section row, not just
 * the chevron, toggles collapse/expand"): the WHOLE header band is the
 * click/keyboard target. `role="button"`, `tabIndex`, `aria-expanded`, and
 * `aria-label={triggerLabel}` all live on the band itself; the chevron is
 * now purely visual (its rotation still communicates open/closed state, but
 * it carries no click handler, no `aria-expanded`, no `aria-label` of its
 * own — it is not independently operable).
 *
 * Callers passing interactive controls via `header` (move-up/move-down
 * buttons, a KebabMenu trigger, etc.) MUST call `e.stopPropagation()` inside
 * those controls' own `onClick`, or a click on them will bubble up to the
 * band and ALSO toggle collapse. `KebabMenu` (`shared/ui/kebab-menu.tsx`)
 * already does this internally; plain `Button`s passed via `header` do not,
 * and it is the caller's responsibility to add it.
 *
 * API: SectionCollapse({ triggerLabel, header, children, defaultOpen = true }).
 * Uncontrolled — one open/closed boolean per instance, independent of
 * siblings. Defaults to OPEN: the shared tree-row-variants.test.tsx suite
 * renders every registered variant with zero interaction and expects every
 * lesson/control to already be present, so a closed default would hide
 * content and break that suite.
 */

import { useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/shared/utils/cn";

export function SectionCollapse({
  triggerLabel,
  header,
  children,
  defaultOpen = true,
}: {
  triggerLabel: string;
  header: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  function toggle() {
    setOpen((o) => !o);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter") {
      toggle();
    } else if (e.key === " ") {
      // Prevent the page from scrolling on Space, matching native <button> behavior.
      e.preventDefault();
      toggle();
    }
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={triggerLabel}
        onClick={toggle}
        onKeyDown={handleKeyDown}
        className="flex cursor-pointer items-center gap-2 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <span className="flex size-8 shrink-0 items-center justify-center">
          <ChevronDown
            aria-hidden
            data-testid="section-collapse-chevron"
            className={cn(
              "size-4 transition-transform duration-[250ms] ease-in-out motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </span>
        {header}
      </div>
      <div
        data-testid="section-collapse-wrapper"
        className={cn(
          "grid transition-[grid-template-rows] duration-[250ms] ease-in-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
