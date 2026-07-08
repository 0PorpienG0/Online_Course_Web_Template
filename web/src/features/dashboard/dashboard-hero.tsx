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
  return (
    <section
      className="relative flex min-h-48 flex-col justify-end overflow-hidden rounded-xl border border-border p-6 sm:p-8"
      style={courseImageStyle(course.slug, course.thumbnailUrl)}
    >
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent" />
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-wide text-white/70 uppercase">
            Continue learning
          </p>
          <h2 className="mt-1 line-clamp-2 text-2xl font-semibold tracking-tight text-white">
            {course.title}
          </h2>
          {summary.total > 0 && (
            <p className="mt-1 text-sm text-white/80">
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
          <p className="text-sm text-white/70">No lessons yet</p>
        )}
      </div>
    </section>
  );
}
