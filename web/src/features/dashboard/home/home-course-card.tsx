import Link from "next/link";
import { CheckIcon, LockIcon, PlayIcon } from "@/shared/ui/n00-icons";

import { cn } from "@/shared/utils/cn";
import type { HomeCourseCard as CardData } from "../home-model";
import { courseKicker } from "./course-art";
import { CourseCover } from "./course-cover";
import { ProgressLine } from "./progress-line";

// N00 course card with two click targets: the Continue / Review / Start pill
// goes straight to the lesson player; anywhere else on the card opens the
// course page (a stretched title link covers the card under the pill). An
// expired course has no pill — the whole card opens the course page, which
// carries the renew flow.

export const CARD_SHELL =
  "group/card relative grid grid-rows-[auto_1fr] overflow-hidden rounded-[20px] bg-card shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_12px_28px_-20px_rgb(0_0_0/0.3)] transition-[box-shadow,translate,scale] duration-300 ease-out-expo active:scale-[0.985] has-[.card-cta:active]:scale-100 hover:-translate-y-[3px] hover:shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_22px_36px_-22px_rgb(0_0_0/0.35)] motion-reduce:hover:translate-y-0";

export const STRETCHED_LINK =
  "outline-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] focus-visible:after:shadow-[inset_0_0_0_2px_var(--brand)]";

export const CTA_PILL =
  "card-cta relative z-20 inline-flex h-10 flex-none items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap outline-none transition-[filter,scale,box-shadow] duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary hover:brightness-[1.12] hover:shadow-[0_6px_16px_-8px_var(--brand)] [&_svg]:size-3.5";

export type CourseCardView = "grid" | "list";

export function HomeCourseCard({
  card,
  delay,
  view = "grid",
  className,
  "data-flip": flip,
}: {
  card: CardData;
  delay: number;
  /** "list" = a wide row (image left), used by the My courses list view. */
  view?: CourseCardView;
  className?: string;
  /** Key for the My courses FLIP glide. */
  "data-flip"?: string;
}) {
  const { action } = card;
  const list = view === "list";
  return (
    <article
      data-view={view}
      data-flip={flip}
      className={cn(
        CARD_SHELL,
        "reveal-item",
        list && "grid-cols-[120px_minmax(0,1fr)] grid-rows-1 rounded-2xl md:grid-cols-[180px_minmax(0,1fr)]",
        className,
      )}
      style={{ "--d": delay } as React.CSSProperties}
    >
      <div className={cn("overflow-hidden", list && "py-2.5 pl-2.5")}>
        <CourseCover
          slug={card.slug}
          title={card.title}
          thumbnailUrl={card.thumbnailUrl}
          className={cn(
            "transition-[scale] duration-500 ease-out-expo group-hover/card:scale-[1.04] group-has-[.card-cta:hover]/card:scale-100",
            list ? "h-full min-h-[68px] rounded-[10px]" : "aspect-video",
            card.expired && "opacity-75 grayscale-[.85]",
          )}
        />
      </div>
      <div
        className={cn(
          "flex min-w-0 flex-col gap-1.5 px-4 pt-3.5 pb-4",
          list &&
            "gap-0.5 px-3.5 pt-2.5 pb-3 md:px-5 md:py-3 xl:grid xl:grid-cols-[minmax(0,1fr)_220px_auto] xl:items-center xl:gap-x-6",
        )}
      >
        <div className="grid min-w-0 gap-1.5">
          <p className="text-[12.5px] leading-normal font-medium text-muted-foreground">
            {courseKicker(card.slug, card.title)}
          </p>
          <h3
            className={cn(
              "text-base leading-[1.4] font-semibold text-foreground",
              list ? "line-clamp-1 text-[15px]" : "line-clamp-2 min-h-[2.8em]",
            )}
          >
            <Link href={`/courses/${card.slug}`} className={STRETCHED_LINK}>
              {card.title}
            </Link>
          </h3>
          <p className={cn("line-clamp-1 text-[13px] text-muted-foreground", list && "hidden md:block")}>
            {card.note}
          </p>
        </div>
        {!card.expired && card.total > 0 ? (
          <ProgressLine pct={card.pct} finished={card.finished} label={`${card.title} progress`} />
        ) : (
          list && <span className="hidden xl:block" />
        )}
        <div
          className={cn(
            "mt-auto flex items-center justify-between gap-2.5 pt-1.5 text-[12.5px]",
            list && "pt-0.5 xl:m-0 xl:gap-4 xl:p-0",
          )}
        >
          <span className="text-muted-foreground tabular-nums">
            {card.total > 0 ? `${card.completedCount} of ${card.total} lessons` : " "}
          </span>
          {card.expired ? (
            <span className={cn("inline-flex items-center gap-1.5 text-muted-foreground", list ? "h-[34px]" : "h-10")}>
              <LockIcon className="size-3.5" aria-hidden="true" />
              Ended
            </span>
          ) : (
            action && (
              <Link
                href={`/watch/${action.lessonId}`}
                className={cn(
                  CTA_PILL,
                  list && "h-[34px] px-3 text-[13px]",
                  action.label === "Review"
                    ? "bg-brand-soft text-brand-ink"
                    : "bg-primary text-primary-foreground",
                )}
              >
                {action.label === "Review" ? (
                  <CheckIcon aria-hidden="true" />
                ) : (
                  <PlayIcon aria-hidden="true" className="fill-current" />
                )}
                {action.label}
              </Link>
            )
          )}
        </div>
      </div>
    </article>
  );
}
