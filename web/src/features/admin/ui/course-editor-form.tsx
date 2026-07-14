"use client";

// T3 — admin course-editor UI. Edits an existing course's metadata via
// updateCourseAction: the real authorization boundary lives in
// update-course-core.ts (admin any course, teacher only owned) — this is
// only the surface. Prefilled from the CourseRow the server page already
// fetched. The delete section (T4) is a sibling component,
// CourseDeleteSection, rendered by the editor page below this form.

import { useState } from "react";

import { Button, buttonVariants } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { updateCourseAction } from "@/features/admin/courses";
import type { UpdateCourseResult } from "@/features/admin/update-course-core";
import type { CourseAccessType, CourseRow } from "@/features/admin/types";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  not_staff: "You don’t have permission to edit courses.",
  not_owner: "You can only edit courses you teach.",
  course_not_found: "This course no longer exists.",
  invalid_input: "Check the title, slug, and duration fields and try again.",
  slug_unavailable: "That slug is already taken by another course — choose a different one.",
  // F9 — thumbnail-upload validation reasons (from /api/admin/courses/thumbnail).
  unsupported_type: "Only JPEG, PNG, or WebP images are supported.",
  too_large: "Image must be 5 MB or smaller.",
};

// F9 — upload state for the thumbnail file input. A separate small state
// machine from `result` (the save-form result) since the upload and the
// Save button are independent actions that can each be in flight or errored
// without affecting the other.
type ThumbnailUploadState =
  | { status: "idle" }
  | { status: "uploading" }
  | { status: "error"; reason: string };

const selectClassName =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3 text-base sm:text-sm shadow-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

const textareaClassName =
  "flex min-h-24 w-full rounded-lg border border-input bg-background px-3 py-2 text-base sm:text-sm shadow-sm placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

export function CourseEditorForm({
  course,
  thumbnailUploadEnabled,
}: {
  course: CourseRow;
  /** F9 — server-computed from isBunnyStorageConfigured() (bunny-storage.ts).
   * true: show the file uploader. false: Bunny Storage isn't configured —
   * fall back to the raw thumbnail-URL paste field so the app still works. */
  thumbnailUploadEnabled: boolean;
}) {
  const [title, setTitle] = useState(course.title);
  const [slug, setSlug] = useState(course.slug);
  const [description, setDescription] = useState(course.description ?? "");
  const [thumbnailUrl, setThumbnailUrl] = useState(course.thumbnailUrl ?? "");
  const [uploadState, setUploadState] = useState<ThumbnailUploadState>({ status: "idle" });
  const [priceTHB, setPriceTHB] = useState(
    course.priceTHB === null ? "" : String(course.priceTHB),
  );
  const [accessType, setAccessType] = useState<CourseAccessType>(course.accessType);
  const [durationDays, setDurationDays] = useState(
    course.durationDays === null ? "" : String(course.durationDays),
  );
  const [watchTimeCapHours, setWatchTimeCapHours] = useState(
    course.watchTimeCapHours === null ? "" : String(course.watchTimeCapHours),
  );
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UpdateCourseResult | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    const res = await updateCourseAction({
      courseId: course.id,
      patch: {
        title,
        slug,
        description: description.trim() === "" ? null : description,
        thumbnailUrl: thumbnailUrl.trim() === "" ? null : thumbnailUrl,
        priceTHB: priceTHB.trim() === "" ? null : Number(priceTHB),
        accessType,
        durationDays: accessType === "duration" ? Number(durationDays) : null,
        watchTimeCapHours: watchTimeCapHours.trim() === "" ? null : Number(watchTimeCapHours),
      },
    });
    setBusy(false);
    setResult(res);
  }

  // F9 — proxies the file to /api/admin/courses/thumbnail (route.ts), which
  // authorizes and forwards it to Bunny Storage server-side (the AccessKey
  // never reaches this browser code). On success, feeds the returned URL
  // into the same `thumbnailUrl` state the raw-URL input used to drive
  // directly, so the existing Save → updateCourseAction path is unchanged.
  async function handleThumbnailFile(file: File) {
    setUploadState({ status: "uploading" });
    const formData = new FormData();
    formData.set("courseId", course.id);
    formData.set("file", file);

    let json: { ok: boolean; url?: string; reason?: string };
    try {
      const res = await fetch("/api/admin/courses/thumbnail", {
        method: "POST",
        body: formData,
      });
      json = await res.json();
    } catch {
      setUploadState({ status: "error", reason: "bunny_error" });
      return;
    }

    if (!json.ok || !json.url) {
      setUploadState({ status: "error", reason: json.reason ?? "bunny_error" });
      return;
    }

    setThumbnailUrl(json.url);
    setUploadState({ status: "idle" });
  }

  const disabled =
    busy ||
    title.trim() === "" ||
    slug.trim() === "" ||
    (accessType === "duration" && durationDays.trim() === "");

  return (
    <div className="space-y-8">
      <form onSubmit={handleSave} className="space-y-6">
        <div className="space-y-1.5">
          <label htmlFor="title" className="text-sm font-medium">
            Title
          </label>
          <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="slug" className="text-sm font-medium">
            Slug
          </label>
          <Input id="slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="description" className="text-sm font-medium">
            Description
          </label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={textareaClassName}
          />
        </div>

        {thumbnailUploadEnabled ? (
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Thumbnail image</span>
            {thumbnailUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- external Bunny CDN URL, not an optimizable local asset (mirrors course-visuals.ts's background-image approach for the same reason).
              <img
                src={thumbnailUrl}
                alt="Course thumbnail preview"
                className="h-24 w-40 rounded-md border border-input object-cover"
              />
            )}
            <div>
              <label className={buttonVariants({ variant: "outline", size: "sm" })}>
                {uploadState.status === "uploading"
                  ? "Uploading…"
                  : thumbnailUrl
                    ? "Change thumbnail"
                    : "Upload thumbnail"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  aria-label="Upload course thumbnail"
                  disabled={uploadState.status === "uploading"}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void handleThumbnailFile(file);
                  }}
                />
              </label>
            </div>
            {uploadState.status === "error" && (
              <p role="alert" className="text-sm text-destructive">
                {REASON_COPY[uploadState.reason] ?? "Upload failed — try again."}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <label htmlFor="thumbnail-url" className="text-sm font-medium">
              Thumbnail URL
            </label>
            <Input
              id="thumbnail-url"
              value={thumbnailUrl}
              onChange={(e) => setThumbnailUrl(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Image upload isn’t set up yet — paste an image URL instead.
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="price-thb" className="text-sm font-medium">
            Price (THB)
          </label>
          <Input
            id="price-thb"
            type="number"
            min={0}
            value={priceTHB}
            onChange={(e) => setPriceTHB(e.target.value)}
          />
        </div>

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

        <div className="space-y-1.5">
          <label htmlFor="watch-cap-hours" className="text-sm font-medium">
            Watch-time cap (hours)
          </label>
          <Input
            id="watch-cap-hours"
            type="number"
            min={0}
            placeholder="Uncapped"
            value={watchTimeCapHours}
            onChange={(e) => setWatchTimeCapHours(e.target.value)}
          />
        </div>

        <Button type="submit" disabled={disabled}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </form>

      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {REASON_COPY[result.reason] ?? "Something went wrong."}
        </p>
      )}
      {result && result.ok && (
        <p role="status" className="text-sm text-muted-foreground">
          Saved.
        </p>
      )}
    </div>
  );
}
