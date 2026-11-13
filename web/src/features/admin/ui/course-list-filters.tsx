"use client";

/**
 * Search + status filter wrapper around the locked `AdminCourseList`
 * presentation (decision B, `editor-list-danger-pick-lock-decisions`). One
 * text input matches title OR teacher name — not a separate teacher
 * dropdown; a native `<select>` (the `course-editor-form.tsx` idiom, no
 * shared Select primitive exists yet) narrows by published/draft/all.
 *
 * Owns `query`/`status` state and derives the filtered items via the pure
 * `filterAdminCourseListItems`; `AdminCourseList` itself stays untouched and
 * dumb. Full Thai copy (decision 7a).
 */
import { useState } from "react";

import {
  COURSE_STATUS_LABEL,
  filterAdminCourseListItems,
  type AdminCourseListItemView,
  type CourseStatus,
} from "@/features/admin/admin-course-list-core";
import { Input } from "@/shared/ui/input";
import { AdminCourseList } from "@/features/admin/ui/course-list";

const selectClassName =
  "flex h-10 pointer-coarse:h-11 w-full sm:w-auto rounded-lg border border-input bg-background px-3 text-base sm:text-sm shadow-sm focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none";

export interface AdminCourseListFiltersProps {
  items: AdminCourseListItemView[];
  /** Show the owning teacher (admin perspective) — passed through to `AdminCourseList`. */
  showTeacher: boolean;
}

export function AdminCourseListFilters({ items, showTeacher }: AdminCourseListFiltersProps) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<CourseStatus | "all">("all");

  const filtered = filterAdminCourseListItems(items, { query, status });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหาชื่อคอร์สหรือชื่อครู"
          aria-label="ค้นหาชื่อคอร์สหรือชื่อครู"
          className="sm:max-w-xs"
        />
        <label className="flex items-center gap-2 text-sm text-muted-foreground sm:shrink-0">
          <span className="whitespace-nowrap">สถานะ</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as CourseStatus | "all")}
            className={selectClassName}
            aria-label="สถานะ"
          >
            <option value="all">ทั้งหมด</option>
            <option value="published">{COURSE_STATUS_LABEL.published}</option>
            <option value="draft">{COURSE_STATUS_LABEL.draft}</option>
          </select>
        </label>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground">ไม่พบคอร์สที่ตรงกับการค้นหา</p>
      ) : (
        <AdminCourseList items={filtered} showTeacher={showTeacher} />
      )}
    </div>
  );
}
