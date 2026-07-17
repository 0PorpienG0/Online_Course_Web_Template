"use client";

import * as React from "react";

import { cn } from "@/shared/utils/cn";

// ---------------------------------------------------------------------------
// Tabs — generic hand-rolled tablist primitive (shadcn/Radix-shaped API, no
// dependency added). Shared across admin surfaces; the first consumer is the
// admin course-editor's Content / Details / Students / Danger tabs, but this
// file must never learn what a "course" or a "chapter" is — callers own the
// labels and panel content, this owns the tablist mechanics and the look.
//
// Composition-variant note: downstream composition boards will explore
// different tab PRESENTATIONS (underline, pill, segmented, vertical rail) on
// top of this same mechanics layer. Every part below merges a caller
// `className` via `cn()` last, so a variant can override the default skin
// utility-by-utility without forking the component.
//
// Content-mount choice: TabsContent stays mounted at all times and toggles
// the `hidden` attribute rather than unmounting the inactive panel. The
// course editor keeps live, uncommitted form state per tab (Content/Details/
// Students/Danger) — unmounting on tab-away would silently drop it. `hidden`
// also keeps the DOM/AX wiring (ids, aria-*) stable across switches.
//
// Activation model: automatic activation. Moving roving focus onto a tab
// (via arrow keys) selects it immediately, matching the common ARIA
// tabs pattern (https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) and avoiding
// a second "confirm" keypress. Click always selects regardless of focus.
// ---------------------------------------------------------------------------

type TabsOrientation = "horizontal" | "vertical";

interface TabsContextValue {
  value: string | undefined;
  setValue: (value: string) => void;
  orientation: TabsOrientation;
  idBase: string;
}

const TabsContext = React.createContext<TabsContextValue | null>(null);

function useTabsContext(component: string): TabsContextValue {
  const ctx = React.useContext(TabsContext);
  if (!ctx) {
    throw new Error(`<${component}> must be rendered inside <Tabs>.`);
  }
  return ctx;
}

// Ids are derived from the root's useId() plus the caller's own `value`
// string (already unique per Tabs instance by contract) rather than from a
// second useId() per trigger/panel pair — this keeps a trigger and its panel
// addressable from either component without threading refs between them.
function triggerId(idBase: string, value: string) {
  return `${idBase}-trigger-${value}`;
}
function contentId(idBase: string, value: string) {
  return `${idBase}-content-${value}`;
}

export interface TabsProps extends Omit<React.ComponentPropsWithoutRef<"div">, "onChange" | "defaultValue"> {
  /** Controlled active tab value. Omit (use `defaultValue`) for uncontrolled. */
  value?: string;
  /** Initial active tab value for uncontrolled usage. Ignored if `value` is set. */
  defaultValue?: string;
  /** Fires whenever the active tab changes, controlled or not. */
  onValueChange?: (value: string) => void;
  /** Default "horizontal" (underline tablist). "vertical" is a rail. */
  orientation?: TabsOrientation;
}

function Tabs({
  value: controlledValue,
  defaultValue,
  onValueChange,
  orientation = "horizontal",
  className,
  children,
  ...props
}: TabsProps) {
  const idBase = React.useId();
  const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue);
  const isControlled = controlledValue !== undefined;
  const value = isControlled ? controlledValue : uncontrolledValue;

  const setValue = React.useCallback(
    (next: string) => {
      if (!isControlled) {
        setUncontrolledValue(next);
      }
      onValueChange?.(next);
    },
    [isControlled, onValueChange],
  );

  const contextValue = React.useMemo<TabsContextValue>(
    () => ({ value, setValue, orientation, idBase }),
    [value, setValue, orientation, idBase],
  );

  return (
    <TabsContext.Provider value={contextValue}>
      <div
        data-slot="tabs"
        data-orientation={orientation}
        className={cn(
          "flex gap-4",
          orientation === "horizontal" ? "flex-col" : "flex-row items-start",
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </TabsContext.Provider>
  );
}

export interface TabsListProps extends React.ComponentPropsWithoutRef<"div"> {}

function TabsList({ className, onKeyDown, children, ...props }: TabsListProps) {
  const { orientation } = useTabsContext("TabsList");

  // Roving focus: ArrowRight/ArrowLeft (or Up/Down when vertical) move focus
  // among the tablist's own tabs, wrapping at the ends; Home/End jump to the
  // first/last. Moving focus is enough to activate (see automatic-activation
  // note above) because TabsTrigger selects itself on focus.
  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;

    const list = event.currentTarget;
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]')).filter(
      (tab) => tab.getAttribute("aria-disabled") !== "true" && !tab.hasAttribute("disabled"),
    );
    if (tabs.length === 0) return;

    const currentIndex = tabs.indexOf(document.activeElement as HTMLElement);
    const isHorizontal = orientation === "horizontal";
    const nextKey = isHorizontal ? "ArrowRight" : "ArrowDown";
    const prevKey = isHorizontal ? "ArrowLeft" : "ArrowUp";

    let nextIndex: number | null = null;
    if (event.key === nextKey) {
      nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % tabs.length;
    } else if (event.key === prevKey) {
      nextIndex = currentIndex === -1 ? tabs.length - 1 : (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      tabs[nextIndex].focus();
    }
  }

  return (
    <div
      role="tablist"
      aria-orientation={orientation}
      data-slot="tabs-list"
      data-orientation={orientation}
      onKeyDown={handleKeyDown}
      className={cn(
        "flex gap-1",
        orientation === "horizontal"
          ? "flex-row items-center border-b border-border"
          : "w-fit flex-col items-stretch border-r border-border pr-2",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface TabsTriggerProps extends Omit<React.ComponentPropsWithoutRef<"button">, "value"> {
  value: string;
}

function TabsTrigger({ value, className, disabled, onClick, ...props }: TabsTriggerProps) {
  const { value: activeValue, setValue, orientation, idBase } = useTabsContext("TabsTrigger");
  const isActive = activeValue === value;
  const isVertical = orientation === "vertical";

  return (
    <button
      type="button"
      role="tab"
      id={triggerId(idBase, value)}
      aria-selected={isActive}
      aria-controls={contentId(idBase, value)}
      aria-disabled={disabled || undefined}
      data-slot="tabs-trigger"
      data-state={isActive ? "active" : "inactive"}
      disabled={disabled}
      tabIndex={isActive ? 0 : -1}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || disabled) return;
        setValue(value);
      }}
      onFocus={() => {
        if (!disabled) setValue(value);
      }}
      className={cn(
        // Base: restrained "calm studio" default, not a console. Text-only
        // ember on the active state — ember-ink (not raw ember) since the
        // label sits directly on the app surface, matching DESIGN.md's
        // ember-as-text rule. min-h-11 + leading-normal, never
        // leading-none/tight: Thai labels clip in a tight box.
        "inline-flex min-h-11 items-center justify-center gap-1.5 px-3 py-2 text-sm leading-normal font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors",
        "hover:text-foreground",
        "focus-visible:ring-1 focus-visible:ring-ring",
        "disabled:pointer-events-none disabled:opacity-50",
        isVertical
          ? // Vertical rail reads as a segmented list, not an underline —
            // ember-soft active fill (DESIGN.md: "active-state fill, badges,
            // focus ring") rather than a side border. rounded-md lives here
            // only: the horizontal underline meets a square button corner.
            cn("w-full justify-start rounded-md", isActive && "bg-ember-soft text-ember-ink")
          : // Horizontal underline: a 2px border reserved on every trigger
            // (transparent when inactive) so switching tabs never shifts
            // layout; -mb-px merges the active indicator with the list's
            // own bottom hairline.
            cn(
              "-mb-px border-b-2 border-transparent",
              isActive && "border-ember text-ember-ink",
            ),
        className,
      )}
      {...props}
    />
  );
}

export interface TabsContentProps extends React.ComponentPropsWithoutRef<"div"> {
  value: string;
}

function TabsContent({ value, className, ...props }: TabsContentProps) {
  const { value: activeValue, idBase } = useTabsContext("TabsContent");
  const isActive = activeValue === value;

  return (
    <div
      role="tabpanel"
      id={contentId(idBase, value)}
      aria-labelledby={triggerId(idBase, value)}
      tabIndex={0}
      // Kept mounted always; only `hidden` toggles. See the file-header note
      // on why panels are never unmounted (per-tab form state).
      hidden={!isActive}
      data-slot="tabs-content"
      data-state={isActive ? "active" : "inactive"}
      className={cn("outline-none focus-visible:ring-1 focus-visible:ring-ring", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
