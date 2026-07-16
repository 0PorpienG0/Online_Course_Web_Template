import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, Clock } from "lucide-react";

import { Badge } from "@/shared/ui/badge";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";
import type { DashboardCourseView } from "./dashboard-course-view";

// The dashboard's "continue learning" banner for the learner's most-recently
// active enrolled course, locked from the component board's "Marquee Next"
// direction.
//
// The bet: TYPE SCALE is the loud element. The next-lesson title runs at true
// hero size — the loudest text on the dashboard — because the one thing a
// returning learner wants is "what am I watching next", not the course name
// they already know. A small CONTAINED thumbnail tile sits beside it for
// identity, never full-bleed.
//
// This replaces a full-bleed thumbnail under a dark gradient scrim. Gradients
// are banned system-wide (guarded in src/design-system.test.ts), and the scrim
// was also the reason the old hero put copy on raw photography. Confidence
// here comes from type scale and density instead.
//
// Progress is a secondary signal, shown as a segmented per-lesson rail rather
// than a percentage: it visualizes the lesson count directly instead of
// collapsing it to one number.

/**
 * CONTAIN the thumbnail (never cover-crop it into a scrim target) so the whole
 * image stays inside its tile. Mirrors course-visuals.ts's URL guard, but
 * swaps backgroundSize — the shared helper covers, this one contains.
 */
function containedThumbnailStyle(thumbnailUrl: string | null): CSSProperties {
  if (thumbnailUrl && /^https:\/\//.test(thumbnailUrl)) {
    return {
      backgroundImage: `url("${thumbnailUrl.replace(/"/g, "%22")}")`,
      backgroundSize: "contain",
      backgroundRepeat: "no-repeat",
      backgroundPosition: "center",
    };
  }
  return {};
}

function ThumbnailTile({ view, className }: { view: DashboardCourseView; className?: string }) {
  const hasThumbnail = Boolean(view.thumbnailUrl);
  return (
    <div
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border",
        !hasThumbnail && "bg-secondary",
        className,
      )}
      style={containedThumbnailStyle(view.thumbnailUrl)}
    >
      {!hasThumbnail && (
        <span className="font-display font-medium text-muted-foreground">{view.title.charAt(0)}</span>
      )}
    </div>
  );
}

/**
 * Above this many lessons the per-lesson segments stop being readable — each
 * one degenerates into a sub-pixel sliver and the gaps eat the rail — so the
 * rail collapses to one continuous meter. The segmented form is the point of
 * this direction; this is the graceful floor under it, not a redesign.
 */
const MAX_SEGMENTS = 20;

function LessonProgressRail({ total, completed }: { total: number; completed: number }) {
  if (total <= 0) return null;
  const clamped = Math.min(Math.max(completed, 0), total);

  const meter = {
    role: "progressbar" as const,
    "aria-valuenow": clamped,
    "aria-valuemin": 0,
    "aria-valuemax": total,
    "aria-label": `${clamped} จาก ${total} บทเรียน`,
  };

  if (total > MAX_SEGMENTS) {
    return (
      <div {...meter} className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${Math.round((clamped / total) * 100)}%` }}
        />
      </div>
    );
  }

  return (
    <div {...meter} className="flex gap-1">
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={cn("h-1.5 flex-1 rounded-full", index < clamped ? "bg-primary" : "bg-muted")}
        />
      ))}
    </div>
  );
}

/**
 * The one primary next action. A null `nextUp` is never a dead CTA — it's a
 * calm, factual note (DESIGN Security Tone: expired reads as a plain fact, not
 * an error). An expired enrollment has no live lesson to resume, so the
 * view-model forces `nextUp` to null upstream.
 */
function ContinueCta({ view, className }: { view: DashboardCourseView; className?: string }) {
  if (!view.nextUp) {
    return (
      <div className={cn("flex flex-wrap items-center gap-2", className)}>
        {view.isExpired && <Badge variant="neutral">หมดอายุ</Badge>}
        <p className="text-sm text-muted-foreground">
          {view.isExpired ? "การเข้าถึงคอร์สนี้หมดอายุแล้ว" : "ยังไม่มีบทเรียนในคอร์สนี้"}
        </p>
      </div>
    );
  }

  return (
    <Link
      href={`/watch/${view.nextUp.lessonId}`}
      className={cn(buttonVariants({ variant: "default" }), className)}
    >
      {view.nextUp.label}
      <ArrowRight aria-hidden className="size-4" />
    </Link>
  );
}

// Calm entrance: fade + small translate, honoring prefers-reduced-motion via
// the motion-safe variant (no transform/opacity change at all when reduced
// motion is requested).
const ENTRANCE =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300";

export function DashboardHero({ view }: { view: DashboardCourseView }) {
  const { nextUp } = view;

  return (
    <article
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-background p-6 shadow-sm transition-shadow duration-200 hover:shadow-md sm:p-8",
        ENTRANCE,
      )}
    >
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
        <ThumbnailTile view={view} className="aspect-square w-20 text-2xl sm:w-24" />

        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">เรียนต่อ</p>
          <h2 className="mt-1 line-clamp-2 font-display text-4xl leading-[1.1] font-medium tracking-tight text-foreground sm:text-5xl">
            {nextUp ? nextUp.lessonTitle : view.title}
          </h2>
          {nextUp && (
            <p className="mt-2 line-clamp-1 text-sm text-muted-foreground">
              {view.title} <ChevronRight aria-hidden className="inline size-3.5 align-[-2px]" />{" "}
              {nextUp.chapterTitle}
            </p>
          )}

          <div className="mt-5 max-w-md">
            <LessonProgressRail total={view.lessonCount} completed={view.completedCount} />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-4">
            <ContinueCta view={view} />
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              {view.lessonCount > 0 && (
                <span className="tabular-nums">
                  {view.completedCount} / {view.lessonCount} บทเรียน
                </span>
              )}
              {view.totalDurationLabel && (
                <span className="flex items-center gap-1 tabular-nums">
                  <Clock aria-hidden className="size-3.5" />
                  {view.totalDurationLabel}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
