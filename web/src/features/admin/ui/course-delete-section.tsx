"use client";

// T4 — admin course delete UI (type-to-confirm). The real authorization
// boundary lives in delete-course-core.ts (admin any course, teacher only
// owned — same manageCourse gate as the editor's save). This component only
// surfaces the enrollment blast-radius and gates the destructive action
// behind an exact-title retype, mirroring course-editor-form.tsx's
// REASON_COPY + authzReasonCopy pattern. Kept as its own file rather than
// folded into CourseEditorForm to keep that form from growing a second,
// unrelated concern.

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { deleteCourseAction } from "@/features/admin/courses";
import type { DeleteCourseResult } from "@/features/admin/delete-course-core";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  not_staff: "You don’t have permission to delete courses.",
  not_owner: "You can only delete courses you teach.",
  course_not_found: "This course no longer exists.",
  confirmation_mismatch: "The typed title didn’t match. Check the spelling and try again.",
};

export function CourseDeleteSection({
  courseId,
  title,
  enrollmentCount,
}: {
  courseId: string;
  title: string;
  enrollmentCount: number;
}) {
  const router = useRouter();
  const [confirmationTitle, setConfirmationTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DeleteCourseResult | null>(null);

  async function handleDelete() {
    setBusy(true);
    setResult(null);
    const res = await deleteCourseAction({ courseId, confirmationTitle });
    if (res.ok) {
      router.push("/admin/courses");
      return;
    }
    setBusy(false);
    setResult(res);
  }

  const disabled = busy || confirmationTitle !== title;

  return (
    <div className="space-y-4 rounded-xl border border-destructive/30 bg-destructive/5 p-6">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-destructive">Danger zone</h2>
        <p className="text-sm text-muted-foreground">
          Deleting this course will also remove {enrollmentCount} enrolled student
          {enrollmentCount === 1 ? "" : "s"} and their progress. This cannot be undone.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="confirm-title" className="text-sm font-medium">
          Type <span className="font-semibold">{title}</span> to confirm
        </label>
        <Input
          id="confirm-title"
          value={confirmationTitle}
          onChange={(e) => setConfirmationTitle(e.target.value)}
        />
      </div>

      <Button
        type="button"
        variant="destructive"
        disabled={disabled}
        onClick={() => void handleDelete()}
      >
        {busy ? "Deleting…" : "Delete course"}
      </Button>

      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {REASON_COPY[result.reason] ?? "Something went wrong."}
        </p>
      )}
    </div>
  );
}
