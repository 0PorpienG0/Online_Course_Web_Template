/**
 * Pure view-model for the redesigned admin course LIST (`/admin/courses`).
 *
 * The plain list was a title-only `<ul>`; the redesign (decision 4a) surfaces
 * a rich contract per course — thumbnail, published/draft status, lesson count,
 * enrollment count, and (for admin viewers) the owning teacher. This module is
 * the single derivation the list-item presentation components consume, so those
 * components stay dumb — no status-mapping or placeholder-initial branching in
 * JSX. Mirrors the dashboard's `dashboard-course-view.ts` seam.
 *
 * No Prisma, no I/O, no React, no server-only imports. `toAdminCourseListRow`
 * reshapes the store's Prisma selection into the flat row; `deriveAdminCourseListItem`
 * turns that row into the presentation view-model.
 */

/** A course is either live (`published`) or a `draft` — the F11 publish toggle. */
export type CourseStatus = "published" | "draft";

/** Thai status copy — the admin beachhead (decision 7a). */
export const COURSE_STATUS_LABEL: Record<CourseStatus, string> = {
  published: "เผยแพร่แล้ว",
  draft: "ฉบับร่าง",
};

/**
 * The flat per-course row the list works with — counts already reduced to
 * numbers. Produced by the store (`toAdminCourseListRow`) from the Prisma
 * selection; consumed by `deriveAdminCourseListItem`.
 */
export interface AdminCourseListRow {
  id: string;
  title: string;
  slug: string;
  thumbnailUrl: string | null;
  published: boolean;
  teacherName: string;
  lessonCount: number;
  enrollmentCount: number;
}

/** The Prisma selection shape the store hands to `toAdminCourseListRow`. */
export interface AdminCoursePrismaRow {
  id: string;
  title: string;
  slug: string;
  thumbnailUrl: string | null;
  published: boolean;
  teacher: { name: string };
  _count: { enrollments: number };
  /** Pre-filtered to `type: "lesson"` by the query — counted by length here. */
  contentNodes: { id: string }[];
}

/**
 * The store contract the rich admin list depends on — one query per scope
 * (admin: all courses; teacher: only owned). Declared here beside its row type
 * so `courseStore` can `satisfies` it without `types.ts` importing the core.
 */
export interface AdminCourseListStore {
  listForAdminList(): Promise<AdminCourseListRow[]>;
  listOwnedForAdminList(teacherId: string): Promise<AdminCourseListRow[]>;
}

/** The presentation view-model every list-item variant consumes. */
export interface AdminCourseListItemView {
  id: string;
  /** The editor route this row links to. */
  href: string;
  title: string;
  /** Placeholder glyph for the flat surface-2 tile when there's no thumbnail. */
  initial: string;
  thumbnailUrl: string | null;
  status: CourseStatus;
  /** Thai status label, e.g. "เผยแพร่แล้ว" / "ฉบับร่าง". */
  statusLabel: string;
  teacherName: string;
  lessonCount: number;
  enrollmentCount: number;
}

/**
 * Reshapes one Prisma course selection into the flat `AdminCourseListRow`:
 * lifts `teacher.name`, counts the pre-filtered lesson nodes, and unwraps the
 * `_count` aggregate. Kept pure (no Prisma import) so the reshape is testable
 * in memory, mirroring `leaseListStore`/`enrollmentListStore`'s map step.
 */
export function toAdminCourseListRow(row: AdminCoursePrismaRow): AdminCourseListRow {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    thumbnailUrl: row.thumbnailUrl,
    published: row.published,
    teacherName: row.teacher.name,
    lessonCount: row.contentNodes.length,
    enrollmentCount: row._count.enrollments,
  };
}

/** The placeholder glyph: the title's first non-space char, upper-cased. */
function courseInitial(title: string): string {
  const first = title.trim().charAt(0);
  return first === "" ? "?" : first.toUpperCase();
}

/**
 * Derives the list-item view-model for a single course. Maps the `published`
 * boolean to the `status`/`statusLabel` pair (so variants render status without
 * re-deriving copy), computes the placeholder initial, and builds the editor
 * `href`. Counts pass through untouched (including 0).
 */
export function deriveAdminCourseListItem(row: AdminCourseListRow): AdminCourseListItemView {
  const status: CourseStatus = row.published ? "published" : "draft";
  return {
    id: row.id,
    href: `/admin/courses/${row.id}`,
    title: row.title,
    initial: courseInitial(row.title),
    thumbnailUrl: row.thumbnailUrl,
    status,
    statusLabel: COURSE_STATUS_LABEL[status],
    teacherName: row.teacherName,
    lessonCount: row.lessonCount,
    enrollmentCount: row.enrollmentCount,
  };
}

/**
 * Search + status filter for the admin course list (locked decision B). One
 * text query matches title OR teacher name (no separate teacher dropdown);
 * `status: "all"` is the default that filters nothing.
 */
export interface AdminCourseListFilter {
  query: string;
  status: CourseStatus | "all";
}

/**
 * Applies `filter` to `items`: status filters exactly when `status !== "all"`,
 * and the (trimmed, case-insensitive) query must appear in either `title` or
 * `teacherName`. An empty query matches every item. Both conditions AND
 * together. Pure — no I/O, safe for the presentation layer to call per render.
 */
export function filterAdminCourseListItems(
  items: AdminCourseListItemView[],
  filter: AdminCourseListFilter,
): AdminCourseListItemView[] {
  const query = filter.query.trim().toLowerCase();

  return items.filter((item) => {
    if (filter.status !== "all" && item.status !== filter.status) {
      return false;
    }
    if (query === "") {
      return true;
    }
    return (
      item.title.toLowerCase().includes(query) || item.teacherName.toLowerCase().includes(query)
    );
  });
}
