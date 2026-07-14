import Link from "next/link";

import type { ContinueAction, OutlineSummary } from "@/features/player/outline-core";
import { courseImageStyle } from "@/features/course-site/course-visuals";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// T5 — dashboard "continue learning" hero. The top-of-page banner for the
// learner's most-recently-active enrolled course (or the newest enrollment
// when nothing has been started yet — see pickMostRecentCourse's fallback in
// the page). Purely presentational: the caller derives `summary` (via
// deriveOutlineSummary) and `action` (via deriveContinueAction) from the
// course's outline.
//
// When the course has zero lessons, `action.lessonId` is null — there is
// nothing to link to, so we render a muted "No lessons yet" note instead of
// a dead button.
export interface DashboardHeroCourse {
  title: string;
  slug: string;
  thumbnailUrl: string | null;
}

export function DashboardHero({
  course,
  summary,
  action,
}: {
  course: DashboardHeroCourse;
  summary: OutlineSummary;
  action: ContinueAction;
}) {
  const hasThumbnail = Boolean(course.thumbnailUrl);

  return (
    <section
      className={cn(
        "relative flex min-h-48 flex-col justify-end overflow-hidden rounded-xl border border-border p-6 sm:p-8",
        !hasThumbnail && "bg-secondary",
      )}
      style={courseImageStyle(course.slug, course.thumbnailUrl)}
    >
      {/* Dark scrim only makes sense over a photographic thumbnail image —
          a flat surface-2 placeholder must stay legible without it. */}
      {hasThumbnail && (
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent" />
      )}
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div>
          <p
            className={cn(
              "text-xs font-medium tracking-wide uppercase",
              hasThumbnail ? "text-white/70" : "text-muted-foreground",
            )}
          >
            Continue learning
          </p>
          <h2
            className={cn(
              "mt-1 line-clamp-2 text-2xl font-semibold tracking-tight",
              hasThumbnail ? "text-white" : "text-foreground",
            )}
          >
            {course.title}
          </h2>
          {summary.total > 0 && (
            <p
              className={cn(
                "mt-1 text-sm",
                hasThumbnail ? "text-white/80" : "text-muted-foreground",
              )}
            >
              {summary.completedCount} / {summary.total} lessons
            </p>
          )}
        </div>
        {action.lessonId ? (
          <Link
            href={`/watch/${action.lessonId}`}
            className={cn(buttonVariants({ variant: "default" }))}
          >
            {action.label}
          </Link>
        ) : (
          <p
            className={cn(
              "text-sm",
              hasThumbnail ? "text-white/70" : "text-muted-foreground",
            )}
          >
            No lessons yet
          </p>
        )}
      </div>
    </section>
  );
}
