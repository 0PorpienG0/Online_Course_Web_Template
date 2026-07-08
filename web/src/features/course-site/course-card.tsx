import Link from "next/link";

import { courseImageStyle } from "./course-visuals";

// A single card for an ENROLLED course. Used on both the dashboard grid and
// "My Courses". Links to the course detail page. The image area falls back
// to a slug-seeded gradient (with the title initial) when the course has no
// thumbnail.
//
// Progress bar behaviour: `progress` is optional so the card also works for
// callers that don't have per-lesson progress yet.
//   - Present with total > 0: renders a thin bar (bg-muted track, bg-primary
//     fill) sized to completedCount/total, plus a "n / m lessons" label.
//   - Present with total === 0: renders a subtle "No lessons yet" note
//     instead of a bar, avoiding a divide-by-zero fill.
//   - Absent: renders no progress UI at all.
export interface CourseCardData {
  slug: string;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  progress?: { completedCount: number; total: number };
}

export function CourseCard({ course }: { course: CourseCardData }) {
  const { progress } = course;
  const pct =
    progress && progress.total > 0
      ? Math.round((progress.completedCount / progress.total) * 100)
      : 0;

  return (
    <Link
      href={`/courses/${course.slug}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-border bg-background shadow-sm transition-shadow hover:shadow-md"
    >
      <div
        className="relative flex aspect-video items-center justify-center"
        style={courseImageStyle(course.slug, course.thumbnailUrl)}
      >
        {!course.thumbnailUrl && (
          <span
            aria-hidden
            className="text-4xl font-bold text-white/90 drop-shadow-sm"
          >
            {course.title.charAt(0)}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <h3 className="line-clamp-2 font-semibold tracking-tight transition-colors group-hover:text-primary">
          {course.title}
        </h3>
        {course.description && (
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {course.description}
          </p>
        )}
        {progress &&
          (progress.total > 0 ? (
            <div className="mt-1 space-y-1">
              <div
                role="progressbar"
                aria-valuenow={progress.completedCount}
                aria-valuemin={0}
                aria-valuemax={progress.total}
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {progress.completedCount} / {progress.total} lessons
              </p>
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">No lessons yet</p>
          ))}
      </div>
    </Link>
  );
}
