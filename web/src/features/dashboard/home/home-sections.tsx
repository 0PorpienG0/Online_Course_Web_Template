import Link from "next/link";
import { ChevronRightIcon } from "@/shared/ui/n00-icons";

import { cn } from "@/shared/utils/cn";
import { RevealGroup } from "./motion";

// Section scaffolding for the home page's horizontal rows (N00): a title +
// subtitle header with an optional "See all" link, then a snap-scrolling row
// that bleeds to the page gutter. The row reveals as one block when it first
// scrolls into view (see RevealGroup), never per card on horizontal scroll.

export function HomeRowSection({
  title,
  subtitle,
  seeAll,
  columns,
  children,
}: {
  title: string;
  subtitle: string;
  seeAll?: { href: string; count: number };
  /** Card width per breakpoint: courses show 4 across on desktop, history 5. */
  columns: "courses" | "history";
  children: React.ReactNode;
}) {
  return (
    <RevealGroup as="section" className="mt-2.5 grid min-w-0 gap-3">
      <div className="reveal-item flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base leading-normal font-semibold text-foreground sm:text-[17px]">{title}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p>
        </div>
        {seeAll && (
          <Link
            href={seeAll.href}
            className="group/all inline-flex h-9 flex-none items-center gap-1.5 rounded-full pr-2 pl-3.5 text-sm font-semibold whitespace-nowrap text-brand-ink outline-none transition-[background-color,scale] duration-200 hover:bg-brand-soft active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            See all
            <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-brand-soft px-1.5 text-xs tabular-nums">
              {seeAll.count}
            </span>
            <ChevronRightIcon
              className="size-[15px] transition-transform duration-300 group-hover/all:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        )}
      </div>
      <div
        className={cn(
          "home-row -mx-4 grid snap-x snap-mandatory scroll-px-4 auto-cols-[78%] grid-flow-col gap-3.5 overflow-x-auto overscroll-x-contain px-4 pt-1 pb-3.5",
          "md:-mx-11 md:scroll-px-11 md:px-11 md:pb-4",
          columns === "courses"
            ? "md:auto-cols-[calc((100%-42px)/4)]"
            : "auto-cols-[62%] md:auto-cols-[calc((100%-56px)/5)]",
        )}
      >
        {children}
      </div>
    </RevealGroup>
  );
}
