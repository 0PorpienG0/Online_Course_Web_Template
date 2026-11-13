"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { CheckIcon, ChevronDownIcon, GridIcon, LayersIcon, RowsIcon, SortIcon } from "@/shared/ui/n00-icons";

import { cn } from "@/shared/utils/cn";
import type { HomeCourseCard as CardData } from "../home-model";
import { HomeCourseCard, type CourseCardView } from "./home-course-card";

// The My courses page (P20): one toolbar holds the status filter (with
// counts), a sort menu and the grid/list switch. Cards are the dashboard's
// two-target course card. Ended courses always sit last, whatever the sort.

export type CourseFilter = "all" | "progress" | "finished" | "ended";
export type CourseSort = "recent" | "name" | "progress";

const FILTERS: { value: CourseFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "progress", label: "In progress" },
  { value: "finished", label: "Finished" },
  { value: "ended", label: "Ended" },
];

const SORTS: { value: CourseSort; label: string; short: string }[] = [
  { value: "recent", label: "Recently watched", short: "Recent" },
  { value: "name", label: "Name A–Z", short: "A–Z" },
  { value: "progress", label: "Most progress", short: "Progress" },
];

export function statusOf(card: CardData): Exclude<CourseFilter, "all"> {
  return card.expired ? "ended" : card.finished ? "finished" : "progress";
}

/**
 * Filter and order the cards. `cards` arrive most-recently-watched first.
 * Ended courses always go last; the chosen sort applies within each group.
 */
export function arrangeCourses(cards: CardData[], filter: CourseFilter, sort: CourseSort): CardData[] {
  const shown = filter === "all" ? cards : cards.filter((c) => statusOf(c) === filter);
  const indexed = shown.map((card, i) => ({ card, i }));
  indexed.sort((a, b) => {
    const ended = Number(a.card.expired) - Number(b.card.expired);
    if (ended) return ended;
    if (sort === "name") return a.card.title.localeCompare(b.card.title, "th");
    if (sort === "progress") return b.card.pct - a.card.pct || a.i - b.i;
    return a.i - b.i;
  });
  return indexed.map((x) => x.card);
}

const VIEW_KEY = "my-courses-view";

/** A segmented control whose white pill slides to the pressed option. */
function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  iconOnly = false,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number; icon?: React.ReactNode }[];
  iconOnly?: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    const on = root?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!root || !on) return;
    const measure = () => setPill({ x: on.offsetLeft, w: on.offsetWidth });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [value]);

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className="relative isolate inline-flex max-w-full flex-none gap-0.5 overflow-x-auto rounded-xl bg-muted p-[3px] [scrollbar-width:none]"
    >
      <i
        aria-hidden="true"
        className={cn(
          "absolute inset-y-[3px] left-0 -z-10 rounded-[9px] bg-card shadow-[0_0_0_0.5px_rgb(0_0_0/0.06),0_2px_6px_-1px_rgb(0_0_0/0.14)] transition-[transform,width,opacity] duration-[420ms] ease-spring [transition-timing-function:var(--ease-spring),var(--ease-out-expo),ease] motion-reduce:transition-none",
          pill ? "opacity-100" : "opacity-0",
        )}
        style={pill ? { width: pill.w, transform: `translateX(${pill.x}px)` } : undefined}
      />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            aria-label={iconOnly ? o.label : undefined}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex h-[34px] items-center gap-[5px] rounded-[9px] text-[13.5px] font-medium whitespace-nowrap outline-none transition-[color,scale] duration-200 active:scale-96 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
              iconOnly ? "w-9 justify-center [&_svg]:size-[17px]" : "px-[9px]",
              on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.icon}
            {!iconOnly && o.label}
            {o.count != null && (
              <span
                className={cn(
                  "inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-[5px] text-[11.5px] tabular-nums transition-colors",
                  on ? "bg-brand-soft text-brand-ink" : "bg-foreground/[0.06]",
                )}
              >
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function SortMenu({ value, onChange }: { value: CourseSort; onChange: (v: CourseSort) => void }) {
  const current = SORTS.find((s) => s.value === value) ?? SORTS[0];
  return (
    <Menu.Root>
      <Menu.Trigger className="group/sort inline-flex h-10 items-center gap-1.5 rounded-xl bg-muted pr-2.5 pl-3 text-[13.5px] text-muted-foreground outline-none transition-[background-color,scale] duration-200 hover:bg-foreground/[0.07] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-96 [&_svg]:size-[15px]">
        <SortIcon aria-hidden="true" />
        <span>
          Sort: <b className="font-semibold text-foreground">{current.short}</b>
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className="transition-transform duration-300 ease-out-expo group-data-[popup-open]/sort:rotate-180"
        />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6}>
          <Menu.Popup className="z-[60] grid min-w-[210px] origin-[var(--transform-origin)] gap-0.5 rounded-2xl bg-popover p-1.5 shadow-[0_0_0_1px_rgb(0_0_0/0.07),0_20px_40px_-16px_rgb(0_0_0/0.35)] outline-none transition-[opacity,scale] duration-200 ease-out-expo data-[ending-style]:scale-96 data-[ending-style]:opacity-0 data-[starting-style]:scale-96 data-[starting-style]:opacity-0 motion-reduce:transition-none">
            <Menu.RadioGroup value={value} onValueChange={(v) => onChange(v as CourseSort)}>
              {SORTS.map((s) => (
                <Menu.RadioItem
                  key={s.value}
                  value={s.value}
                  closeOnClick
                  className="flex h-10 cursor-pointer items-center justify-between gap-2.5 rounded-[10px] px-3 text-sm outline-none select-none data-[checked]:font-semibold data-[highlighted]:bg-muted"
                >
                  {s.label}
                  <Menu.RadioItemIndicator
                    keepMounted
                    className="text-primary transition-[opacity,scale] duration-300 ease-spring data-[unchecked]:scale-60 data-[unchecked]:opacity-0"
                  >
                    <CheckIcon className="size-[15px]" aria-hidden="true" />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function CoursesLibrary({ cards }: { cards: CardData[] }) {
  const [filter, setFilter] = useState<CourseFilter>("all");
  const [sort, setSort] = useState<CourseSort>("recent");
  const [view, setView] = useState<CourseCardView>("grid");

  // Remember the grid/list choice per browser (a convenience only).
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_KEY);
      // Reading storage is only possible after mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved === "list" || saved === "grid") setView(saved);
    } catch {
      /* storage blocked: keep the default */
    }
  }, []);
  const changeView = (v: CourseCardView) => {
    setView(v);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* ignore */
    }
  };

  const counts = useMemo(() => {
    const c = { all: cards.length, progress: 0, finished: 0, ended: 0 };
    for (const card of cards) c[statusOf(card)]++;
    return c;
  }, [cards]);
  const shown = useMemo(() => arrangeCourses(cards, filter, sort), [cards, filter, sort]);

  // P20: cards glide to their new place when the filter, sort or view changes
  // (FLIP). Newly shown cards fade + scale in; a view switch also fades.
  const gridRef = useRef<HTMLDivElement | null>(null);
  const lastRects = useRef(new Map<string, DOMRect>());
  const lastView = useRef(view);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const items = grid ? [...grid.querySelectorAll<HTMLElement>("[data-flip]")] : [];
    const before = lastRects.current;
    const viewChanged = lastView.current !== view;
    const reduce =
      typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, DOMRect>();
    for (const el of items) {
      // A glide still running from the last change would skew the measure.
      // (Script animations only — CSS ones like the page-load rise stay.)
      if (typeof el.getAnimations === "function") {
        for (const anim of el.getAnimations()) {
          if (!("animationName" in anim) && !("transitionProperty" in anim)) anim.cancel();
        }
      }
      const rect = el.getBoundingClientRect();
      next.set(el.dataset.flip!, rect);
      if (reduce || before.size === 0 || typeof el.animate !== "function") continue;
      const prev = before.get(el.dataset.flip!);
      if (!prev) {
        el.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], {
          duration: 320,
          easing: "cubic-bezier(.23,1,.32,1)",
        });
        continue;
      }
      if (viewChanged) el.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 360, easing: "ease-out" });
      const dx = prev.left - rect.left;
      const dy = prev.top - rect.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 480,
        easing: "cubic-bezier(.23,1,.32,1)",
      });
    }
    lastRects.current = next;
    lastView.current = view;
    // After the first paint, cards that re-appear use the glide above, not
    // the page-load rise.
    if (grid && before.size > 0) grid.dataset.settled = "";
  }, [shown, view]);

  return (
    <div className="grid min-w-0 gap-4">
      <div className="reveal-item flex flex-wrap items-center gap-2 rounded-[18px] bg-card/92 p-1.5 shadow-[0_0_0_1px_rgb(0_0_0/0.05),0_14px_30px_-22px_rgb(10_20_60/0.5)] backdrop-blur-[16px] backdrop-saturate-150" style={{ "--d": 1 } as React.CSSProperties}>
        <div className="flex min-w-0 basis-full md:basis-auto">
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={FILTERS.map((f) => ({ ...f, count: counts[f.value] }))}
          />
        </div>
        <span className="flex-1" />
        <SortMenu value={sort} onChange={setSort} />
        <Segmented
          label="View"
          value={view}
          onChange={changeView}
          iconOnly
          options={[
            { value: "grid", label: "Grid", icon: <GridIcon aria-hidden="true" /> },
            { value: "list", label: "List", icon: <RowsIcon aria-hidden="true" /> },
          ]}
        />
      </div>

      {shown.length === 0 ? (
        <div className="grid justify-items-center gap-1 rounded-[20px] bg-muted/60 px-5 py-10 text-center shadow-[inset_0_0_0_1px_var(--border)]">
          <span className="mb-1.5 grid size-11 place-items-center rounded-[14px] bg-card text-muted-foreground shadow-[0_0_0_1px_var(--border)]">
            <LayersIcon className="size-[18px]" aria-hidden="true" />
          </span>
          <b className="text-[15px] font-semibold">Nothing here</b>
          <p className="text-[13.5px] text-muted-foreground">No courses match this filter.</p>
        </div>
      ) : (
        <div
          ref={gridRef}
          data-testid="courses-grid"
          className={cn(
            "grid",
            view === "list" ? "grid-cols-1 gap-2.5" : "grid-cols-1 gap-3.5 md:grid-cols-3 md:gap-[18px]",
          )}
        >
          {shown.map((card, i) => (
            <HomeCourseCard
              key={card.slug}
              card={card}
              view={view}
              delay={Math.min(i + 2, 8)}
              data-flip={card.slug}
            />
          ))}
        </div>
      )}
    </div>
  );
}
