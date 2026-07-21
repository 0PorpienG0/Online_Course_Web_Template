/**
 * The shared descriptor every admin-course-list variant module exports.
 *
 * One module, three genuinely different whole-list presentations (the locked
 * component-first method: >=3 directions a person could actually prefer
 * between, then pick + lock). The board renders whatever this array
 * contains, so a variant set is added or reordered without touching
 * page.tsx. Mirrors `kit/course/_variants/types.ts`.
 */
import type { AdminCourseListItemView } from "@/features/admin/admin-course-list-core";

export interface VariantDescriptor<P> {
  id: "v1" | "v2" | "v3";
  /** Short Thai name for the direction, e.g. "แบบตาราง". */
  name: string;
  /** One Thai line on what this direction argues for — the axis under review. */
  blurb: string;
  Component: React.ComponentType<P>;
}

/**
 * Each variant is a whole-list presentation, not a single row/card — so
 * table-vs-row-vs-card composition can be judged fairly, at real width,
 * against the real fixture set.
 */
export interface AdminCourseListVariantProps {
  items: AdminCourseListItemView[];
  /**
   * The admin perspective (multi-teacher is real) shows the owning teacher;
   * a teacher viewing their own course list passes `false` and every variant
   * must omit the teacher column/line entirely, not just blank it out.
   */
  showTeacher: boolean;
}

export type AdminCourseListVariant = VariantDescriptor<AdminCourseListVariantProps>;
