"use client";

/**
 * Add-lesson mini-form, shared by all three variants. Split into its own
 * client-boundary file for the same reason as kebab-menu.tsx and
 * secondary-disclosure.tsx: its onSubmit handler can't live in
 * tree-row-variants.tsx, which stays a plain server-evaluable module so the
 * server-component board page can `.map()` over its `treeRowVariants` data
 * export.
 */

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

import type { TreeRowSectionFixture } from "./types";

export const sectionAddLessonLabel = (title: string) => `ชื่อบทเรียนใหม่ในบท "${title}"`;

export function AddLessonForm({ section }: { section: TreeRowSectionFixture }) {
  return (
    <form className="flex items-center gap-2" onSubmit={(e) => e.preventDefault()}>
      <Input aria-label={sectionAddLessonLabel(section.title)} placeholder="ชื่อบทเรียนใหม่" className="max-w-64" />
      <Button type="submit" variant="outline" size="sm">
        เพิ่มบทเรียน
      </Button>
    </form>
  );
}
