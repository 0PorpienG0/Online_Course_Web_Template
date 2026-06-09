import Link from "next/link";

import { courseImageStyle, formatTHB } from "./course-visuals";

// A single catalog card. Used on both the landing (featured) and the full
// catalog grid. Links to the public detail page. The image area falls back to a
// slug-seeded gradient (with the title initial) when the course has no
// thumbnail; the price tag is omitted entirely when priceTHB is null.
export interface CourseCardData {
  slug: string;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  priceTHB: number | null;
}

export function CourseCard({ course }: { course: CourseCardData }) {
  const price = formatTHB(course.priceTHB);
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
        {price && (
          <span className="absolute right-2 top-2 rounded-md bg-background/85 px-2 py-1 text-xs font-medium text-foreground backdrop-blur">
            {price}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <h3 className="font-semibold tracking-tight transition-colors group-hover:text-primary">
          {course.title}
        </h3>
        {course.description && (
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {course.description}
          </p>
        )}
      </div>
    </Link>
  );
}
