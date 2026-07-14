import Link from "next/link";

// F6 — compact "Courses you teach" section for the learner dashboard.
// `getMyCourses` only returns enrolled+published courses, so a teacher/admin
// with no enrollments (or whose own courses are still drafts) would
// otherwise never see their own courses here. This is a pure presentational
// server component: no data fetching, just the taught-course list handed
// down from the page. Renders nothing when the viewer teaches no courses,
// so callers can render it unconditionally in both the empty and non-empty
// dashboard branches.
export function TaughtCoursesSection({
  courses,
}: {
  courses: { id: string; title: string; published: boolean }[];
}) {
  if (courses.length === 0) return null;

  return (
    <section className="mt-10">
      <h2 className="mb-6 text-xl font-semibold tracking-tight">Courses you teach</h2>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {courses.map((course) => (
          <li key={course.id}>
            <Link
              href={`/admin/courses/${course.id}`}
              className="block truncate px-4 py-3 text-sm transition-colors hover:bg-muted"
            >
              {course.title}
              {!course.published && (
                <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                  Draft
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
