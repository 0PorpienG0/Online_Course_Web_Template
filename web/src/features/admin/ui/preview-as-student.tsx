"use client";

// F3 — "Preview as student" admin control. The real authorization/self-enroll
// boundary lives in preview-core.ts (previewCourse — admin any course,
// teacher only owned, same manageCourse gate as the editor's save and
// course-delete-section's delete). This component only calls the action and
// navigates to the resulting course slug, mirroring course-delete-section.tsx's
// busy/result/REASON_COPY idiom.

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/shared/ui/button";
import { previewCourseAction } from "@/features/admin/preview";
import type { PreviewResult } from "@/features/admin/preview-core";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  not_staff: "You don’t have permission to preview courses.",
  not_owner: "You can only preview courses you teach.",
  course_not_found: "This course no longer exists.",
};

export function PreviewAsStudent({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PreviewResult | null>(null);

  async function handlePreview() {
    setBusy(true);
    setResult(null);
    const res = await previewCourseAction({ courseId });
    if (res.ok) {
      router.push(`/courses/${res.slug}`);
      return;
    }
    setBusy(false);
    setResult(res);
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => void handlePreview()}
      >
        {busy ? "Opening preview…" : "Preview as student"}
      </Button>

      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {REASON_COPY[result.reason] ?? "Something went wrong."}
        </p>
      )}
    </div>
  );
}
