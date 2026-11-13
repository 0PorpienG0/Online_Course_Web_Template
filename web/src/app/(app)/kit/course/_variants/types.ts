/**
 * The shared descriptor every course-home variant module exports.
 *
 * One module per undecided composite, each exporting exactly three genuinely
 * different directions (the locked component-first method: >=3 variants a
 * person could actually prefer between, then pick + lock). The board renders
 * whatever these arrays contain, so a variant set is added or reordered
 * without touching page.tsx.
 */
import type { CourseHeaderView, OutlineChapterView, WatchBudgetView } from "../_derive";

export interface VariantDescriptor<P> {
  id: "v1" | "v2" | "v3";
  /** Short Thai name for the direction, e.g. "แบบไทม์ไลน์". */
  name: string;
  /** One Thai line on what this direction argues for — the axis under review. */
  blurb: string;
  Component: React.ComponentType<P>;
}

/** The course header owns the page's identity block and its single CTA. */
export interface CourseHeaderVariantProps {
  header: CourseHeaderView;
  /**
   * The derived watch-budget view-model, or `null` for an uncapped
   * enrollment. Round 3 killed the `budgetSlot` seam (a pre-rendered facet
   * handed in from outside): the header now renders the budget ITSELF, as one
   * fact among the metadata tier's "access" group, alongside the expiry date
   * — not as a separately-composed block bolted on below the tier.
   */
  budget: WatchBudgetView | null;
}

export interface CourseOutlineVariantProps {
  chapters: OutlineChapterView[];
}

export interface WatchBudgetVariantProps {
  budget: WatchBudgetView;
}

export type CourseHeaderVariant = VariantDescriptor<CourseHeaderVariantProps>;
export type CourseOutlineVariant = VariantDescriptor<CourseOutlineVariantProps>;
export type WatchBudgetVariant = VariantDescriptor<WatchBudgetVariantProps>;
