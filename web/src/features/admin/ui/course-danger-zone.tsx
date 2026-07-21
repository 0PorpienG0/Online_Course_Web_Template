"use client";

// Click-to-reveal outer wrap for CourseDeleteSection (locked decision:
// editor-list-danger-pick-lock-decisions, decision C). CourseDeleteSection's
// own internals (confirm-to-delete, redirect, error copy) stay untouched —
// this component only adds a calmer entry point: the destructive block
// doesn't render at all until the admin/teacher deliberately asks for it.

import { useState } from "react";

import { Button } from "@/shared/ui/button";
import { CourseDeleteSection } from "./course-delete-section";

export function CourseDangerZone({
  courseId,
  title,
  enrollmentCount,
}: {
  courseId: string;
  title: string;
  enrollmentCount: number;
}) {
  const [revealed, setRevealed] = useState(false);

  if (!revealed) {
    return (
      <Button type="button" variant="outline" onClick={() => setRevealed(true)}>
        ลบคอร์ส
      </Button>
    );
  }

  return (
    <CourseDeleteSection courseId={courseId} title={title} enrollmentCount={enrollmentCount} />
  );
}
