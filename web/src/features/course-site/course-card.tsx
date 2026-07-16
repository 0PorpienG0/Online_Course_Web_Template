import Link from "next/link";
import { ChevronRight, Play } from "lucide-react";

import type { DashboardCourseView } from "@/features/dashboard/dashboard-course-view";
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/utils/cn";
import { courseImageStyle } from "./course-visuals";

// A single card for an ENROLLED course. Used by both the dashboard grid and
// "My Courses" — this is the redesign's yardstick component (highest reuse),
// locked from the component board's "Cover Studio" direction.
//
// The bet: the thumbnail IS the hook. A full aspect-video image leads and is
// kept clean of overlay copy (DESIGN "keep copy off raw photo"); the only
// thing that ever appears on the image is a calm hover-reveal play glyph.
// Everything else — meta, progress, next-up — lives in a quiet strip below.
//
// The card deliberately renders NO description: the picked direction leads
// with the cover, and a two-line blurb under every title turned the grid into
// a wall of prose that buried the one thing a returning learner wants (where
// am I, and what's next). `DashboardCourseView.description` stays populated
// for other course-site surfaces; this component just doesn't spend the
// vertical space on it.
//
// `isExpired` drops every PROGRESS affordance (bar, counts, percent) but
// keeps the structural facts (chapters/lessons/duration) — it never implies
// "you were this far along" once access has lapsed. The card stays dimmed +
// grayscale but remains a live <Link> to the course page, which renders the
// renew flow: deliberately still clickable, not disabled.
export function CourseCard({ view }: { view: DashboardCourseView }) {
  const { slug, title, thumbnailUrl, isExpired, nextUp } = view;
  const hasLessons = view.lessonCount > 0;
  const hasProgress = !isExpired && hasLessons;

  return (
    <Link
      href={`/courses/${slug}`}
      className={cn(
        "group flex h-full flex-col overflow-hidden rounded-lg border border-border bg-background shadow-sm transition-shadow duration-200 hover:shadow-md",
        isExpired && "grayscale opacity-60 hover:shadow-sm",
      )}
    >
      <div
        className={cn(
          "relative flex aspect-video shrink-0 items-center justify-center overflow-hidden",
          !thumbnailUrl && "bg-secondary",
        )}
        style={courseImageStyle(slug, thumbnailUrl)}
      >
        {!thumbnailUrl && (
          <span aria-hidden className="font-heading text-4xl font-semibold text-muted-foreground">
            {title.charAt(0)}
          </span>
        )}

        {!isExpired && nextUp && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            <span className="flex size-12 items-center justify-center rounded-full bg-background/90 shadow-sm">
              <Play aria-hidden className="size-5 text-primary" />
            </span>
          </div>
        )}

        {isExpired && (
          <div className="absolute right-2.5 top-2.5">
            <Badge variant="neutral">หมดอายุ</Badge>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-2 font-heading text-base font-semibold tracking-tight transition-colors group-hover:text-primary">
          {title}
        </h3>

        <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <span className="tabular-nums">{view.chapterCount} บท</span>
          <span aria-hidden>·</span>
          <span className="tabular-nums">{view.lessonCount} บทเรียน</span>
          {view.totalDurationLabel && (
            <>
              <span aria-hidden>·</span>
              <span className="tabular-nums">{view.totalDurationLabel}</span>
            </>
          )}
        </div>

        <div className="mt-auto flex flex-col gap-2 pt-2">
          {hasProgress && (
            <div className="space-y-1">
              <div
                role="progressbar"
                aria-valuenow={view.percentComplete}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none"
                  style={{ width: `${view.percentComplete}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {view.completedCount}/{view.lessonCount} บทเรียน
                </span>
                <span className="tabular-nums">{view.percentComplete}%</span>
              </div>
            </div>
          )}

          {!isExpired && !hasLessons && <p className="text-xs text-muted-foreground">ยังไม่มีบทเรียน</p>}

          {!isExpired && nextUp && (
            <div className="flex items-center justify-between gap-2 border-t border-border pt-2 text-sm">
              <span className="truncate">
                <span className="font-medium text-primary">{nextUp.label}</span>
                <span className="text-muted-foreground"> · {nextUp.lessonTitle}</span>
              </span>
              <ChevronRight
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
              />
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}
