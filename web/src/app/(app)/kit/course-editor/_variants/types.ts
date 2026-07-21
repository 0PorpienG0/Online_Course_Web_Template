/**
 * The shared descriptor every course-editor composition variant module
 * exports. Mirrors kit/admin-courses/_variants/types.ts.
 *
 * The axis under review here is NOT the tab mechanism (already decided:
 * tabs, not scroll) — it's tab PRESENTATION (underline / pill / rail), the
 * Content tab's internal layout, and where PreviewAsStudent lives. One
 * module, >=3 whole-page compositions, all consuming the exact same course
 * fixture so they can never disagree about the numbers being compared.
 */
import type { CourseEditorFixture } from "../_fixtures";

export interface VariantDescriptor<P> {
  id: "v1" | "v2" | "v3";
  /** Short Thai name for the direction, e.g. "เส้นใต้ต่อเนื่อง". */
  name: string;
  /** One Thai line naming this variant's tab-treatment + Preview placement. */
  blurb: string;
  Component: React.ComponentType<P>;
}

export interface CourseEditorVariantProps {
  course: CourseEditorFixture;
}

export type CourseEditorVariant = VariantDescriptor<CourseEditorVariantProps>;
