/**
 * Admin course-LIST presentation — the LOCKED direction (v2 "แบบแถวรายการ",
 * list rows) picked from the /kit/admin-courses variant board.
 *
 * Why rows won over the table and card-grid directions: `/admin/courses` is a
 * wide workbench, but DESIGN.md's aesthetic is a "calm private studio, not a
 * cold secure console" — which argues against a dense table. Rows are
 * content-first and comfortable, give the whole row as one tap target to the
 * editor (the right management gesture), and reuse verbatim in the Capacitor /
 * Electron mobile shells (the table needs horizontal scroll). They reuse the
 * locked CourseCard placeholder idiom and the shared Badge primitive.
 *
 * Consumes the `AdminCourseListItemView` view-model from
 * `admin-course-list-core.ts`; no data-shaping happens here. `showTeacher` is
 * the admin perspective (multi-teacher is real) — a teacher viewing their own
 * courses passes `false` and the teacher line is omitted entirely.
 */
import Link from "next/link";

import type { AdminCourseListItemView } from "@/features/admin/admin-course-list-core";
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/utils/cn";

// ── shared thumbnail-or-placeholder tile ──────────────────────────────────
// DESIGN "Media & Placeholders": no-thumbnail is a flat `bg-secondary` tile +
// the course initial in `font-heading ... text-muted-foreground`, `aria-hidden`
// — no gradient, no white text, no drop-shadow. The one place that idiom lives.

function Thumb({
  thumbnailUrl,
  initial,
  className,
  initialClassName,
}: {
  thumbnailUrl: string | null;
  initial: string;
  className: string;
  initialClassName?: string;
}) {
  if (thumbnailUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- external Bunny CDN
      // URL, not an optimizable local asset (mirrors course-visuals.ts). alt=""
      // — decorative; the adjacent title already carries the meaning.
      <img src={thumbnailUrl} alt="" className={cn(className, "object-cover")} />
    );
  }
  return (
    <div className={cn(className, "flex items-center justify-center bg-secondary")}>
      <span
        aria-hidden
        className={cn("font-heading font-semibold text-muted-foreground", initialClassName)}
      >
        {initial}
      </span>
    </div>
  );
}

// ── status badge — the domain->intent mapping lives here; Badge stays blind ──

function StatusBadge({ view }: { view: AdminCourseListItemView }) {
  return (
    <Badge intent={view.status === "published" ? "accent" : "neutral"}>{view.statusLabel}</Badge>
  );
}

// ── meta fragments (numbers always tabular-nums, never mono) ────────────────

function LessonCount({ view }: { view: AdminCourseListItemView }) {
  return (
    <span>
      <span className="tabular-nums">{view.lessonCount}</span> บทเรียน
    </span>
  );
}

function EnrollmentCount({ view }: { view: AdminCourseListItemView }) {
  return (
    <span>
      <span className="tabular-nums">{view.enrollmentCount}</span> ผู้เรียน
    </span>
  );
}

function TeacherLine({ view }: { view: AdminCourseListItemView }) {
  return <span>ครู{view.teacherName}</span>;
}

export interface AdminCourseListProps {
  items: AdminCourseListItemView[];
  /** Show the owning teacher (admin perspective). A teacher's own list omits it. */
  showTeacher: boolean;
}

export function AdminCourseList({ items, showTeacher }: AdminCourseListProps) {
  return (
    <ul className="space-y-3">
      {items.map((view) => (
        <li key={view.id}>
          <Link
            href={view.href}
            className="group flex min-h-11 items-center gap-4 rounded-lg border border-border bg-card p-3 shadow-sm transition-shadow duration-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:p-4"
          >
            <Thumb
              thumbnailUrl={view.thumbnailUrl}
              initial={view.initial}
              className="size-14 shrink-0 overflow-hidden rounded-lg sm:size-16"
              initialClassName="text-lg"
            />

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-heading font-semibold tracking-tight text-foreground group-hover:text-primary">
                  {view.title}
                </h3>
                <StatusBadge view={view} />
              </div>
              <div className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
                <LessonCount view={view} />
                <span aria-hidden>·</span>
                <EnrollmentCount view={view} />
                {showTeacher && (
                  <>
                    <span aria-hidden>·</span>
                    <TeacherLine view={view} />
                  </>
                )}
              </div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
