"use client";

// V4 row anatomy for CourseTreeEditor — promoted from the tree-row kit
// board's picked-final direction (kit/tree-row/_variants/tree-row-variants.tsx
// TreeRowVariantD) into production. Presentational only: every piece here
// takes fully-resolved primitives/callbacks as props and holds no state or
// business logic of its own — all state, handlers, and mutation logic stay
// in course-tree-editor.tsx, unchanged. The Thai copy-builders below are
// recreated fresh (not imported) from the kit board's wording — a kit board
// is disposable exploration scaffolding, never a dependency of production
// code, per the redesign's rule.
//
// Locked refinement (tree-row-v4-refinements-grilled-decisions): the section
// kebab's item order is unpublish → rename → delete (NOT the kit board's
// original rename → unpublish → delete, which this promotion also fixed).

import Link from "next/link";
import { ChevronDown, ChevronUp, CircleCheck, Loader2, Plus, Upload } from "lucide-react";

import { Button, buttonVariants } from "@/shared/ui/button";
import { KebabMenu, MenuItemButton } from "@/shared/ui/kebab-menu";
import { cn } from "@/shared/utils/cn";
import type { AdminLessonRow } from "@/features/admin/content-node-core";
import type { LessonUpload } from "./course-tree-editor";

// ── Thai aria-label / copy builders ─────────────────────────────────────────

export const sectionMoveUpLabel = (title: string) => `ย้ายบท "${title}" ขึ้น`;
export const sectionMoveDownLabel = (title: string) => `ย้ายบท "${title}" ลง`;
export const sectionRenameLabel = (title: string) => `แก้ไขชื่อบท "${title}"`;
export const sectionDeleteLabel = (title: string) => `ลบบท "${title}"`;
export const sectionKebabLabel = (title: string) => `ตัวเลือกเพิ่มเติมสำหรับบท "${title}"`;
export const sectionCollapseLabel = (title: string) => `ย่อ/ขยายบท "${title}"`;
export const sectionUnpublishLabel = (title: string) => `ยกเลิกเผยแพร่บท "${title}"`;

export const lessonMoveUpLabel = (title: string) => `ย้ายบทเรียน "${title}" ขึ้น`;
export const lessonMoveDownLabel = (title: string) => `ย้ายบทเรียน "${title}" ลง`;
export const lessonEditChaptersLabel = (title: string) => `แก้ไขบทในวิดีโอของ "${title}"`;
export const lessonPublishLabel = (title: string, published: boolean) =>
  published ? `ยกเลิกเผยแพร่บทเรียน "${title}"` : `เผยแพร่บทเรียน "${title}"`;
export const lessonRenameLabel = (title: string) => `แก้ไขชื่อบทเรียน "${title}"`;
export const lessonDeleteLabel = (title: string) => `ลบบทเรียน "${title}"`;
export const lessonKebabLabel = (title: string) => `ตัวเลือกเพิ่มเติมสำหรับบทเรียน "${title}"`;

export const uploadVideoLabel = (title: string) => `อัปโหลดวิดีโอสำหรับ "${title}"`;
export const reuploadVideoLabel = (title: string) => `อัปโหลดวิดีโอใหม่สำหรับ "${title}"`;

// 3b — "Add row" triggers. Clicking one inserts a local-only draft (no
// server call — see course-tree-editor.tsx's handleAddSectionRow/
// handleAddLessonRow + submitDraftCreate) that only becomes a real
// createSectionAction/createLessonAction call once the user hits Save.
export const addSectionRowLabel = () => `เพิ่มบทใหม่`;
export const addLessonRowLabel = (sectionTitle: string) => `เพิ่มบทเรียนใหม่ในบท "${sectionTitle}"`;

// ── section action cluster: reorder (stopPropagation — nested in
// SectionCollapse's header) + kebab (unpublish → rename → delete) ──────────

export function SectionActions({
  title,
  index,
  total,
  disabled,
  onMoveUp,
  onMoveDown,
  onRename,
  onDelete,
}: {
  title: string;
  index: number;
  total: number;
  disabled: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={sectionMoveUpLabel(title)}
        disabled={disabled || index === 0}
        onClick={(e) => {
          e.stopPropagation();
          onMoveUp();
        }}
      >
        <ChevronUp aria-hidden className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={sectionMoveDownLabel(title)}
        disabled={disabled || index === total - 1}
        onClick={(e) => {
          e.stopPropagation();
          onMoveDown();
        }}
      >
        <ChevronDown aria-hidden className="size-4" />
      </Button>
      <KebabMenu label={sectionKebabLabel(title)} disabled={disabled}>
        {/* Presentational placeholder — no real handler. There is no
            section-level `published` field in the data model (F11 publish/
            draft is lesson-level only); this is intentionally inert
            scaffolding, matching the kit board's SectionActionsD. */}
        <MenuItemButton ariaLabel={sectionUnpublishLabel(title)}>ยกเลิกเผยแพร่</MenuItemButton>
        <MenuItemButton ariaLabel={sectionRenameLabel(title)} onClick={onRename}>
          แก้ไขชื่อ
        </MenuItemButton>
        <MenuItemButton ariaLabel={sectionDeleteLabel(title)} destructive onClick={onDelete}>
          ลบ
        </MenuItemButton>
      </KebabMenu>
    </div>
  );
}

// ── "Add row" trigger: reads as a normal list row (full-width, dashed
// outline), not a small icon button — it sits directly in the section/lesson
// list flow so it feels like the next row you'd add, not a toolbar action.
// Clicking it only ever touches the local tree mirror (see
// handleAddSectionRow/handleAddLessonRow in course-tree-editor.tsx); the
// draft row it inserts renders through the SAME rename-form JSX as an
// in-progress rename, so there is no separate "draft row" component here. ──

export function AddRowButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="w-full justify-start gap-2 border-dashed text-muted-foreground hover:text-foreground"
    >
      <Plus aria-hidden className="size-4" />
      {label}
    </Button>
  );
}

// ── Edit-chapters: real Link-vs-disabled-Button gating, verbatim logic ──────

export function EditChaptersControl({
  courseId,
  lessonId,
  title,
  enabled,
}: {
  courseId: string;
  lessonId: string;
  title: string;
  enabled: boolean;
}) {
  if (enabled) {
    return (
      <Link
        href={`/admin/courses/${courseId}/lessons/${lessonId}/chapters`}
        aria-label={lessonEditChaptersLabel(title)}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        แก้ไขบทในวิดีโอ
      </Link>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-label={lessonEditChaptersLabel(title)}
      disabled
      title="Upload a video first"
    >
      แก้ไขบทในวิดีโอ
    </Button>
  );
}

// ── lesson action cluster: reorder + Edit chapters inline, kebab for
// publish/rename/delete. Lessons aren't nested inside a collapse, so — unlike
// SectionActions — no stopPropagation is needed on the reorder buttons. ─────

export function LessonActions({
  courseId,
  lessonId,
  title,
  index,
  total,
  published,
  disabled,
  editChaptersEnabled,
  onMoveUp,
  onMoveDown,
  onTogglePublish,
  onRename,
  onDelete,
}: {
  courseId: string;
  lessonId: string;
  title: string;
  index: number;
  total: number;
  published: boolean;
  disabled: boolean;
  editChaptersEnabled: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onTogglePublish: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={lessonMoveUpLabel(title)}
        disabled={disabled || index === 0}
        onClick={onMoveUp}
      >
        <ChevronUp aria-hidden className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={lessonMoveDownLabel(title)}
        disabled={disabled || index === total - 1}
        onClick={onMoveDown}
      >
        <ChevronDown aria-hidden className="size-4" />
      </Button>
      <EditChaptersControl courseId={courseId} lessonId={lessonId} title={title} enabled={editChaptersEnabled} />
      <KebabMenu label={lessonKebabLabel(title)} disabled={disabled}>
        <MenuItemButton ariaLabel={lessonPublishLabel(title, published)} onClick={onTogglePublish}>
          {published ? "ยกเลิกเผยแพร่" : "เผยแพร่"}
        </MenuItemButton>
        <MenuItemButton ariaLabel={lessonRenameLabel(title)} onClick={onRename}>
          แก้ไขชื่อ
        </MenuItemButton>
        <MenuItemButton ariaLabel={lessonDeleteLabel(title)} destructive onClick={onDelete}>
          ลบ
        </MenuItemButton>
      </KebabMenu>
    </div>
  );
}

// ── upload state — v1's UploadChip treatment (own line, rounded-full pill/
// chip shapes), with production's REAL branching (uploads[lesson.id] local
// phase, then lesson.bunnyVideoId/bunnyStatus fallback) preserved verbatim.
// Only JSX/classes/copy changed from the original inline IIFE. ─────────────

function ProgressMeter({ percent }: { percent: number }) {
  return (
    <div
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

// Thai status copy for a persisted (server-known) bunnyStatus. Mirrors the
// original statusBadgeText's four-branch shape (now removed from
// course-tree-editor.tsx — this is its sole remaining use). "uploading" here
// is the FALLBACK case with no local progress percent (e.g. another tab is
// uploading this lesson's video) — distinct from the local
// upload.phase==="uploading" branch below, which always has a live percent.
function uploadStatusCopy(status: string | null): string {
  if (status === "finished") return "วิดีโอพร้อมใช้งาน";
  if (status === "uploading") return "กำลังอัปโหลด…";
  if (status === "processing") return "กำลังประมวลผลวิดีโอ…";
  if (status === "errored") return "อัปโหลดล้มเหลว";
  return "แนบวิดีโอแล้ว";
}

export function UploadBlock({
  lesson,
  upload,
  onFile,
}: {
  lesson: AdminLessonRow;
  upload: LessonUpload | undefined;
  onFile: (file: File) => void;
}) {
  const title = lesson.title;

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) onFile(file);
  }

  if (upload && upload.phase === "error") {
    return (
      <div className="space-y-1.5">
        <p role="alert" className="text-sm text-destructive">
          {upload.message}
        </p>
        <label className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-fit cursor-pointer")}>
          อัปโหลดใหม่
          <input
            type="file"
            accept="video/*"
            className="sr-only"
            aria-label={reuploadVideoLabel(title)}
            onChange={handleChange}
          />
        </label>
      </div>
    );
  }

  if (upload && upload.phase === "creating") {
    return (
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-1 text-xs text-muted-foreground">
        <Loader2 aria-hidden className="size-3.5 animate-spin" />
        กำลังเตรียมอัปโหลด…
      </span>
    );
  }

  if (upload && upload.phase === "uploading") {
    return (
      <div className="max-w-56 space-y-1">
        <ProgressMeter percent={upload.progress} />
        <p className="text-xs text-muted-foreground">
          กำลังอัปโหลด <span className="tabular-nums">{upload.progress}</span>%
        </p>
      </div>
    );
  }

  if (lesson.bunnyVideoId !== null) {
    // Persisted errored status with no in-flight local upload entry (e.g.
    // discovered on load/poll, or after a page reload past a failed
    // session). The kit board's fixture never modeled this exact state —
    // this alert copy + retry affordance is this promotion's own addition,
    // kept in-family with the local-error branch above (same alert +
    // outline-button-label shape, same reuploadVideoLabel aria).
    if (lesson.bunnyStatus === "errored") {
      return (
        <div className="space-y-1.5">
          <p role="alert" className="text-sm text-destructive">
            {uploadStatusCopy(lesson.bunnyStatus)}
          </p>
          <label className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-fit cursor-pointer")}>
            อัปโหลดใหม่
            <input
              type="file"
              accept="video/*"
              className="sr-only"
              aria-label={reuploadVideoLabel(title)}
              onChange={handleChange}
            />
          </label>
        </div>
      );
    }

    // "finished" is the accessibility fix: text-muted-foreground measured
    // 3.44:1 here and fails AA as text, so the terminal state gets
    // text-success-ink instead (same fix as the kit board's UploadChip).
    const finished = lesson.bunnyStatus === "finished";
    return (
      <span
        role="status"
        aria-live="polite"
        className={cn(
          "inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-1 text-xs",
          finished ? "text-success-ink" : "text-muted-foreground",
        )}
      >
        {finished ? (
          <CircleCheck aria-hidden className="size-3.5 text-success-ink" />
        ) : (
          <Loader2 aria-hidden className="size-3.5 animate-spin" />
        )}
        {uploadStatusCopy(lesson.bunnyStatus)}
      </span>
    );
  }

  return (
    <label className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-fit cursor-pointer")}>
      <Upload aria-hidden className="size-3.5" />
      เพิ่มวิดีโอ
      <input
        type="file"
        accept="video/*"
        className="sr-only"
        aria-label={uploadVideoLabel(title)}
        onChange={handleChange}
      />
    </label>
  );
}
