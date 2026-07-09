"use client";

// T3 — admin create-course UI. Creates a brand-new course via the already-built
// createCourseAction (T2/T3): the real authorization boundary lives there (and
// in create-course-core.ts) — this is only the surface. Admin actors pick a
// teacher to own the course (D2: teacher actors are forced onto themselves by
// the core regardless of client input, so the picker is admin-only). On
// success, redirect straight to the new course's editor.

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { createCourseAction } from "@/features/admin/courses";
import type { CreateCourseResult } from "@/features/admin/create-course-core";
import type { CourseAccessType, UserOption } from "@/features/admin/types";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  not_staff: "You don’t have permission to create courses.",
  invalid_input: "Enter a title and, if using a limited duration, a positive number of days.",
  slug_unavailable: "Couldn’t find an available URL slug for that title — try a different title.",
};

const selectClassName =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3 text-base sm:text-sm shadow-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

export function CreateCourseForm({
  isAdmin,
  selfId,
  teachers,
}: {
  isAdmin: boolean;
  /** The actor's own user id. Used as the teacherId a non-admin (teacher)
   * actor submits — the picker is admin-only, and create-course-core forces a
   * teacher onto themself anyway (D2), but the input must be a non-empty id to
   * clear the core's structural validation. */
  selfId: string;
  teachers?: UserOption[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [teacherId, setTeacherId] = useState(teachers?.[0]?.id ?? selfId);
  const [accessType, setAccessType] = useState<CourseAccessType>("lifetime");
  const [durationDays, setDurationDays] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreateCourseResult | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    const res = await createCourseAction({
      title,
      teacherId,
      accessType,
      durationDays: accessType === "duration" ? Number(durationDays) : undefined,
    });
    setBusy(false);
    setResult(res);
    if (res.ok) {
      router.push(`/admin/courses/${res.courseId}`);
    }
  }

  const disabled =
    busy ||
    title.trim() === "" ||
    (isAdmin && teacherId.trim() === "") ||
    (accessType === "duration" && durationDays.trim() === "");

  return (
    <div className="space-y-8">
      <form onSubmit={handleCreate} className="space-y-6">
        <div className="space-y-1.5">
          <label htmlFor="title" className="text-sm font-medium">
            Title
          </label>
          <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>

        {isAdmin && (
          <div className="space-y-1.5">
            <label htmlFor="teacher" className="text-sm font-medium">
              Teacher
            </label>
            <select
              id="teacher"
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className={selectClassName}
            >
              {(teachers ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.email})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="access-type" className="text-sm font-medium">
            Access policy
          </label>
          <select
            id="access-type"
            value={accessType}
            onChange={(e) => setAccessType(e.target.value as CourseAccessType)}
            className={selectClassName}
          >
            <option value="lifetime">Lifetime</option>
            <option value="duration">Limited duration</option>
          </select>
        </div>

        {accessType === "duration" && (
          <div className="space-y-1.5">
            <label htmlFor="duration-days" className="text-sm font-medium">
              Access duration (days)
            </label>
            <Input
              id="duration-days"
              type="number"
              min={1}
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
            />
          </div>
        )}

        <Button type="submit" disabled={disabled}>
          {busy ? "Creating…" : "Create course"}
        </Button>
      </form>

      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {REASON_COPY[result.reason] ?? "Something went wrong."}
        </p>
      )}
    </div>
  );
}
