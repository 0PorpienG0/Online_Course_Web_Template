/**
 * Admin course-LIST presentation — three genuinely different whole-list
 * directions (decision 4a left "card vs row vs table-row" to this board).
 *
 * All three consume the exact same `{ items, showTeacher }` contract and
 * render the full rich data: thumbnail-or-placeholder, title (linked to the
 * editor), published/draft status, lesson count, enrollment count, and the
 * teacher when `showTeacher` is true. What differs is density and idiom:
 *
 *   v1 table — dense columnar scan; only the title is a link per row (a real
 *              table has one interactive target per row, not a row-sized hit
 *              box), hover recolors the row so the click target still reads.
 *   v2 rows  — full-row tap target, comfortable vertical air, mobile-ready.
 *   v3 cards — cover-led visual catalog, mirrors the student CourseCard idiom
 *              (features/course-site/course-card.tsx) but carries admin facts
 *              (enrollment count, teacher) instead of a learner's progress.
 *
 * DESIGN "Media & Placeholders": no-thumbnail is a flat `bg-secondary` tile +
 * the course initial in `font-heading ... text-muted-foreground`, `aria-hidden`
 * — no gradient, no white text, no drop-shadow. `Thumb` below is the one place
 * that idiom is implemented, shared by all three so it can't drift between
 * directions. Status color mapping (draft -> neutral, published -> accent)
 * lives in `StatusBadge`, also shared, so the mapping can't drift either.
 */
import Link from "next/link";

import type { AdminCourseListItemView } from "@/features/admin/admin-course-list-core";
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/utils/cn";

import type { AdminCourseListVariant, AdminCourseListVariantProps } from "./types";

// ── shared thumbnail-or-placeholder tile ──────────────────────────────────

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
      // eslint-disable-next-line @next/next/no-img-element -- external Bunny
      // CDN URL, not an optimizable local asset (mirrors course-visuals.ts's
      // background-image approach for the same reason). Decorative: the
      // adjacent title already carries the meaning.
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

// ── status badge — owned mapping, the Badge stays domain-blind ───────────

function StatusBadge({ view }: { view: AdminCourseListItemView }) {
  return (
    <Badge intent={view.status === "published" ? "accent" : "neutral"}>{view.statusLabel}</Badge>
  );
}

// ── shared meta fragments (numbers always tabular-nums, never mono) ──────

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

// ---------------------------------------------------------------------------
// v1 — "แบบตาราง" (dense columnar table)
//
// Argues for the workbench read: an admin scanning dozens of courses wants
// every course reduced to one scannable line, with counts aligned in columns
// so lesson/enrollment counts compare at a glance. A real <table> with a
// <thead> — the "scan many courses" direction.
// ---------------------------------------------------------------------------

function AdminCourseTableVariant({ items, showTeacher }: AdminCourseListVariantProps) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary">
            <th scope="col" className="w-16 px-3 py-2.5">
              <span className="sr-only">ภาพปก</span>
            </th>
            <th
              scope="col"
              className="px-3 py-2.5 text-left text-xs font-medium tracking-wide text-muted-foreground"
            >
              คอร์ส
            </th>
            <th
              scope="col"
              className="px-3 py-2.5 text-left text-xs font-medium tracking-wide text-muted-foreground"
            >
              สถานะ
            </th>
            <th
              scope="col"
              className="px-3 py-2.5 text-right text-xs font-medium tracking-wide text-muted-foreground"
            >
              บทเรียน
            </th>
            <th
              scope="col"
              className="px-3 py-2.5 text-right text-xs font-medium tracking-wide text-muted-foreground"
            >
              ผู้เรียน
            </th>
            {showTeacher && (
              <th
                scope="col"
                className="px-3 py-2.5 text-left text-xs font-medium tracking-wide text-muted-foreground"
              >
                ครูผู้สอน
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((view) => (
            <tr
              key={view.id}
              className="border-b border-border transition-colors last:border-b-0 hover:bg-secondary"
            >
              <td className="px-3 py-2.5">
                <Thumb
                  thumbnailUrl={view.thumbnailUrl}
                  initial={view.initial}
                  className="size-10 shrink-0 overflow-hidden rounded-md"
                  initialClassName="text-sm"
                />
              </td>
              <td className="min-w-56 px-3 py-2.5">
                <Link
                  href={view.href}
                  className="font-medium text-foreground underline-offset-2 hover:text-primary hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {view.title}
                </Link>
              </td>
              <td className="px-3 py-2.5">
                <StatusBadge view={view} />
              </td>
              <td className="px-3 py-2.5 text-right text-muted-foreground">
                <LessonCount view={view} />
              </td>
              <td className="px-3 py-2.5 text-right text-muted-foreground">
                <EnrollmentCount view={view} />
              </td>
              {showTeacher && (
                <td className="px-3 py-2.5 text-muted-foreground">
                  <TeacherLine view={view} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// v2 — "แบบแถวรายการ" (list rows)
//
// Argues for the content-first list: each course gets a full-width row you
// can tap anywhere on — thumbnail, title, status, and meta all share one
// generous hit target. Comfortable and tap-friendly enough to reuse verbatim
// on mobile; status sits inline beside the title so the row reads
// top-to-bottom as one sentence instead of a grid of cells.
// ---------------------------------------------------------------------------

function AdminCourseRowsVariant({ items, showTeacher }: AdminCourseListVariantProps) {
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

// ---------------------------------------------------------------------------
// v3 — "แบบการ์ด" (card grid)
//
// Argues for the visual catalog: cover-led cards in a responsive grid, the
// same idiom the student CourseCard uses for the enrolled-course grid, but
// carrying admin facts (enrollment count, teacher) instead of a learner's own
// progress. The status badge sits over the cover — the one place a chip is
// allowed on the image, mirroring CourseCard's "หมดอายุ" badge placement —
// and the teacher line closes the card below a hairline rule, echoing the
// yardstick's next-up row.
// ---------------------------------------------------------------------------

function AdminCourseCardsVariant({ items, showTeacher }: AdminCourseListVariantProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((view) => (
        <Link
          key={view.id}
          href={view.href}
          className="group flex flex-col overflow-hidden rounded-lg border border-border bg-background shadow-sm transition-shadow duration-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <div className="relative aspect-video shrink-0 overflow-hidden">
            <Thumb
              thumbnailUrl={view.thumbnailUrl}
              initial={view.initial}
              className="size-full"
              initialClassName="text-4xl"
            />
            <div className="absolute right-2.5 top-2.5">
              <StatusBadge view={view} />
            </div>
          </div>

          <div className="flex flex-1 flex-col gap-2 p-4">
            <h3 className="line-clamp-2 font-heading text-base font-semibold tracking-tight group-hover:text-primary">
              {view.title}
            </h3>

            <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
              <LessonCount view={view} />
              <span aria-hidden>·</span>
              <EnrollmentCount view={view} />
            </div>

            {showTeacher && (
              <div className="mt-auto border-t border-border pt-2 text-sm text-muted-foreground">
                <TeacherLine view={view} />
              </div>
            )}
          </div>
        </Link>
      ))}
    </div>
  );
}

export const courseListVariants: AdminCourseListVariant[] = [
  {
    id: "v1",
    name: "แบบตาราง",
    blurb: "ตารางความหนาแน่นสูง จัดตัวเลขให้อยู่เป็นคอลัมน์ เหมาะกับการไล่ดูคอร์สจำนวนมาก",
    Component: AdminCourseTableVariant,
  },
  {
    id: "v2",
    name: "แบบแถวรายการ",
    blurb: "แถวเต็มความกว้าง แตะได้ทั้งแถว อ่านสบายและใช้ซ้ำได้บนมือถือ",
    Component: AdminCourseRowsVariant,
  },
  {
    id: "v3",
    name: "แบบการ์ด",
    blurb: "การ์ดนำด้วยภาพปกในกริดตอบสนอง ให้ความรู้สึกเป็นแคตตาล็อกคอร์สที่ดูภาพรวมง่าย",
    Component: AdminCourseCardsVariant,
  },
];
