/**
 * Course tree-editor row-anatomy — four directions for the admin's daily
 * workhorse (features/admin/ui/course-tree-editor.tsx). v1-v3 are genuinely
 * distinct explorations of the axis; v4 is a LOCKED composite of pieces
 * already decided from v1-v3, not a fourth independent exploration.
 * Presentational only, against one shared fixture (see ../_fixtures.ts):
 *
 *   v1 "แถวปุ่มเต็ม"          — every action stays visible inline, grouped by
 *                                a hairline divider (reorder | content | destructive).
 *                                Upload state reads as an inline CHIP. Section
 *                                = bordered card, lessons nested inside it
 *                                (card-in-card, closest to the current shape,
 *                                refined rather than reinvented).
 *   v2 "เมนูจุดไข่ปลา"        — only reorder + "Edit chapters" (the one action
 *                                gated on video readiness) stay inline; publish
 *                                /rename/delete tuck into a per-row kebab menu.
 *                                Upload state gets its own dedicated MEDIA
 *                                STRIP block. Sections lose their border box
 *                                entirely (a hairline rule under the title);
 *                                lessons are a flat divided list with a left
 *                                accent rule instead of a nested card.
 *   v3 "สองชั้น: หลักนอก รองซ่อน" — a two-tier split: reorder + Edit chapters
 *                                stay primary/inline; publish/rename/delete
 *                                are secondary and only appear once an inline
 *                                disclosure is opened (no floating menu, no
 *                                layout shift elsewhere). Upload state is a
 *                                compact inline PILL beside the title. Section
 *                                headers get a soft tinted band (no outline);
 *                                lessons are individually carded with deeper
 *                                indent + a connecting rail, so nesting reads
 *                                by depth rather than by boxes-in-boxes.
 *   v4 "ยุบ/ขยายบท + เมนูจุดไข่ปลา" — a locked composite, not a new exploration:
 *                                v2's kebab menu (section AND lesson rows) +
 *                                v1's UploadChip (own line, not inline) + v3's
 *                                shell (tinted band, carded lessons on a
 *                                connecting rail) + one new axis, a
 *                                per-SECTION collapse/expand toggle
 *                                (SectionCollapse, defaults open) that hides
 *                                a whole section's lessons + add-lesson form
 *                                in one click. The section kebab also gains a
 *                                presentational "unpublish section" item
 *                                (new scaffolding, no real logic).
 *
 * Every real action from course-tree-editor.tsx keeps its aria-label pattern
 * (translated to Thai — the scope's full-Thai-copy requirement covers
 * accessible names too, since this is a lang="th" product). Reorder/rename/
 * delete/publish are presentational no-ops (logic is frozen; only anatomy is
 * under review here) but they render with the same disabled-at-boundary
 * rules and the same aria-labels a reviewer would actually rely on.
 *
 * No top-level "use client" here on purpose: this file's default export,
 * `treeRowVariants`, is plain data (an array containing component
 * references) that the server-component board page calls `.map()` over
 * directly. A "use client" directive here would turn that import into an
 * opaque client reference in RSC, breaking `.map()`. The pieces that
 * actually need client interactivity (KebabMenu, SecondaryDisclosure,
 * SectionCollapse) live in their own "use client" files and are used here
 * only as JSX, which crosses the server/client boundary fine.
 */

import Link from "next/link";
import { AlertTriangle, ChevronDown, ChevronUp, CircleCheck, Loader2, Upload } from "lucide-react";

import { formatLessonDuration } from "@/features/player/outline-core";
import { Badge } from "@/shared/ui/badge";
import { Button, buttonVariants } from "@/shared/ui/button";
import { KebabMenu, MenuItemButton } from "@/shared/ui/kebab-menu";
import { SectionCollapse } from "@/shared/ui/section-collapse";
import { cn } from "@/shared/utils/cn";

import { FIXTURE_COURSE_ID } from "../_fixtures";
import { AddLessonForm } from "./add-lesson-form";
import { SecondaryDisclosure } from "./secondary-disclosure";
import type {
  TreeRowCourseFixture,
  TreeRowLessonFixture,
  TreeRowSectionFixture,
  TreeRowVariant,
  TreeRowVariantProps,
} from "./types";

// ── Thai aria-label / copy builders — shared so wording can't drift between
// the three directions; only LAYOUT differs across variants. ────────────────

export const sectionMoveUpLabel = (title: string) => `ย้ายบท "${title}" ขึ้น`;
export const sectionMoveDownLabel = (title: string) => `ย้ายบท "${title}" ลง`;
export const sectionRenameLabel = (title: string) => `แก้ไขชื่อบท "${title}"`;
export const sectionDeleteLabel = (title: string) => `ลบบท "${title}"`;
export const sectionKebabLabel = (title: string) => `ตัวเลือกเพิ่มเติมสำหรับบท "${title}"`;
export const sectionSecondaryLabel = (title: string) => `ตัวเลือกเพิ่มเติมสำหรับบท "${title}"`;
export const sectionCollapseLabel = (title: string) => `ย่อ/ขยายบท "${title}"`;
export const sectionUnpublishLabel = (title: string) => `ยกเลิกเผยแพร่บท "${title}"`;

export const lessonMoveUpLabel = (title: string) => `ย้ายบทเรียน "${title}" ขึ้น`;
export const lessonMoveDownLabel = (title: string) => `ย้ายบทเรียน "${title}" ลง`;
// "Edit chapters" in the real editor opens the in-video (YouTube-style)
// timestamp-chapter authoring tool for THIS lesson's video — a different
// concept from the section/"บท" this lesson lives in. Named distinctly here
// so the two never read as the same feature.
export const lessonEditChaptersLabel = (title: string) => `แก้ไขบทในวิดีโอของ "${title}"`;
export const lessonPublishLabel = (title: string, published: boolean) =>
  published ? `ยกเลิกเผยแพร่บทเรียน "${title}"` : `เผยแพร่บทเรียน "${title}"`;
export const lessonRenameLabel = (title: string) => `แก้ไขชื่อบทเรียน "${title}"`;
export const lessonDeleteLabel = (title: string) => `ลบบทเรียน "${title}"`;
export const lessonKebabLabel = (title: string) => `ตัวเลือกเพิ่มเติมสำหรับบทเรียน "${title}"`;
export const lessonSecondaryLabel = (title: string) => `ตัวเลือกเพิ่มเติมสำหรับบทเรียน "${title}"`;

export const uploadVideoLabel = (title: string) => `อัปโหลดวิดีโอสำหรับ "${title}"`;
export const reuploadVideoLabel = (title: string) => `อัปโหลดวิดีโอใหม่สำหรับ "${title}"`;

function isFirst(index: number): boolean {
  return index === 0;
}
function isLast(index: number, length: number): boolean {
  return index === length - 1;
}

// ── shared, non-axis fragments — reused by all three so the things NOT under
// review (the Draft badge, the duration formatter, the progress-meter fill,
// and the Edit-chapters gating) can't silently drift between directions. ────

function DraftBadge({ published }: { published: boolean }) {
  if (published) return null;
  return <Badge intent="accent">ฉบับร่าง</Badge>;
}

function DurationLabel({ seconds }: { seconds: number | null }) {
  const label = formatLessonDuration(seconds);
  if (!label) return null;
  return <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{label}</span>;
}

// DESIGN "Color": ember accent is spent on progress. The meter's fill is a
// system rule, not part of the chip/strip/pill axis, so all three variants
// share this one implementation rather than reinventing the bar itself.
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

function EditChaptersControl({
  lesson,
  size = "sm",
}: {
  lesson: TreeRowLessonFixture;
  size?: "xs" | "sm";
}) {
  const enabled = lesson.upload.phase === "finished";
  if (enabled) {
    return (
      <Link
        href={`/admin/courses/${FIXTURE_COURSE_ID}/lessons/${lesson.id}/chapters`}
        aria-label={lessonEditChaptersLabel(lesson.title)}
        className={buttonVariants({ variant: "outline", size })}
      >
        แก้ไขบทในวิดีโอ
      </Link>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      aria-label={lessonEditChaptersLabel(lesson.title)}
      disabled
      title="อัปโหลดวิดีโอก่อน"
    >
      แก้ไขบทในวิดีโอ
    </Button>
  );
}

// ── upload-state treatments — the axis genuinely differs here. ─────────────

// v1: inline CHIP — a small rounded-full pill sitting in the row's own flow.
// Wrapped in one keyed crossfade shell (~180ms) regardless of which branch
// below renders, so a future live phase transition remounts-and-fades; this
// also affects v4, which reuses UploadChip unmodified (single implementation,
// not forked — same reasoning as reusing KebabMenu unmodified for v4).
function UploadChip({ lesson }: { lesson: TreeRowLessonFixture }) {
  const { upload, title } = lesson;

  let content: React.ReactNode;

  if (upload.phase === "errored") {
    content = (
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
          />
        </label>
      </div>
    );
  } else if (upload.phase === "creating") {
    content = (
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-1 text-xs text-muted-foreground">
        <Loader2 aria-hidden className="size-3.5 animate-spin" />
        กำลังเตรียมอัปโหลด…
      </span>
    );
  } else if (upload.phase === "uploading") {
    content = (
      <div className="max-w-56 space-y-1">
        <ProgressMeter percent={upload.progress} />
        <p className="text-xs text-muted-foreground">
          กำลังอัปโหลด <span className="tabular-nums">{upload.progress}</span>%
        </p>
      </div>
    );
  } else if (upload.phase === "processing" || upload.phase === "finished") {
    // "finished" is the accessibility fix: text-muted-foreground measured
    // 3.44:1 here and fails AA as text, so the terminal state gets
    // text-success-ink instead. "processing" is still in flight, not a
    // terminal state, and keeps the muted spinner treatment unchanged.
    const finished = upload.phase === "finished";
    content = (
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
        {finished ? "วิดีโอพร้อมใช้งาน" : "กำลังประมวลผลวิดีโอ…"}
      </span>
    );
  } else {
    // upload.phase === "none"
    content = (
      <label className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-fit cursor-pointer")}>
        <Upload aria-hidden className="size-3.5" />
        เพิ่มวิดีโอ
        <input type="file" accept="video/*" className="sr-only" aria-label={uploadVideoLabel(title)} />
      </label>
    );
  }

  return (
    <div key={upload.phase} className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-[180ms]">
      {content}
    </div>
  );
}

// v2: dedicated MEDIA STRIP — a block-level row with its own icon tile,
// separated from the title row entirely (the "media" reads as its own
// object, not a status word tucked beside the title).
function UploadStrip({ lesson }: { lesson: TreeRowLessonFixture }) {
  const { upload, title } = lesson;

  if (upload.phase === "none") {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-dashed border-border bg-secondary/40 p-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-background">
          <Upload aria-hidden className="size-4 text-muted-foreground" />
        </span>
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">ยังไม่มีวิดีโอ</p>
        <label
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0 cursor-pointer")}
        >
          เพิ่มวิดีโอ
          <input type="file" accept="video/*" className="sr-only" aria-label={uploadVideoLabel(title)} />
        </label>
      </div>
    );
  }

  if (upload.phase === "errored") {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-border bg-secondary/40 p-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-background">
          <AlertTriangle aria-hidden className="size-4 text-muted-foreground" />
        </span>
        <p role="alert" className="min-w-0 flex-1 text-sm text-destructive">
          {upload.message}
        </p>
        <label
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0 cursor-pointer")}
        >
          อัปโหลดใหม่
          <input
            type="file"
            accept="video/*"
            className="sr-only"
            aria-label={reuploadVideoLabel(title)}
          />
        </label>
      </div>
    );
  }

  const spinning = upload.phase === "creating" || upload.phase === "uploading" || upload.phase === "processing";
  const Icon = upload.phase === "finished" ? CircleCheck : Loader2;
  const statusRole = upload.phase === "processing" || upload.phase === "finished" ? "status" : undefined;
  const statusText =
    upload.phase === "creating"
      ? "กำลังเตรียมอัปโหลด…"
      : upload.phase === "processing"
        ? "กำลังประมวลผลวิดีโอ…"
        : upload.phase === "finished"
          ? "วิดีโอพร้อมใช้งาน"
          : null;

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-secondary/40 p-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-background">
        <Icon aria-hidden className={cn("size-4 text-muted-foreground", spinning && "animate-spin")} />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        {upload.phase === "uploading" ? (
          <>
            <ProgressMeter percent={upload.progress} />
            <p className="text-xs text-muted-foreground">
              กำลังอัปโหลด <span className="tabular-nums">{upload.progress}</span>%
            </p>
          </>
        ) : (
          <p role={statusRole} aria-live={statusRole ? "polite" : undefined} className="text-sm text-muted-foreground">
            {statusText}
          </p>
        )}
      </div>
    </div>
  );
}

// v3: compact inline PILL — sits beside the title/duration/Draft badge, so
// the row header reads as one line of facts rather than a separate block.
function UploadPill({ lesson }: { lesson: TreeRowLessonFixture }) {
  const { upload, title } = lesson;

  if (upload.phase === "none") {
    return (
      <label className={cn(buttonVariants({ variant: "outline", size: "xs" }), "cursor-pointer")}>
        เพิ่มวิดีโอ
        <input type="file" accept="video/*" className="sr-only" aria-label={uploadVideoLabel(title)} />
      </label>
    );
  }

  if (upload.phase === "creating") {
    return <p className="text-xs text-muted-foreground">กำลังเตรียมอัปโหลด…</p>;
  }

  if (upload.phase === "uploading") {
    return (
      <div className="flex min-w-32 items-center gap-2">
        <div className="w-20">
          <ProgressMeter percent={upload.progress} />
        </div>
        <span className="text-xs text-muted-foreground">
          <span className="tabular-nums">{upload.progress}</span>%
        </span>
      </div>
    );
  }

  if (upload.phase === "errored") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">
          {upload.message}
        </p>
        <label className="cursor-pointer text-xs font-medium text-primary underline-offset-2 hover:underline">
          อัปโหลดใหม่
          <input
            type="file"
            accept="video/*"
            className="sr-only"
            aria-label={reuploadVideoLabel(title)}
          />
        </label>
      </div>
    );
  }

  // "processing" | "finished"
  return (
    <span
      role="status"
      aria-live="polite"
      className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground"
    >
      {upload.phase === "finished" ? "วิดีโอพร้อมใช้งาน" : "กำลังประมวลผลวิดีโอ…"}
    </span>
  );
}

// ── action-cluster arrangements — the other half of the axis. ──────────────

// v1: always-visible row, grouped by a hairline divider (reorder | content | destructive).
function SectionActionsA({
  section,
  index,
  total,
}: {
  section: TreeRowSectionFixture;
  index: number;
  total: number;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon-sm" aria-label={sectionMoveUpLabel(section.title)} disabled={isFirst(index)}>
          <ChevronUp aria-hidden className="size-4" />
        </Button>
        <Button type="button" variant="outline" size="icon-sm" aria-label={sectionMoveDownLabel(section.title)} disabled={isLast(index, total)}>
          <ChevronDown aria-hidden className="size-4" />
        </Button>
      </div>
      <div className="flex items-center gap-2 border-l border-border pl-2">
        <Button type="button" variant="outline" size="sm" aria-label={sectionRenameLabel(section.title)}>
          แก้ไขชื่อ
        </Button>
        <Button type="button" variant="destructive" size="sm" aria-label={sectionDeleteLabel(section.title)}>
          ลบ
        </Button>
      </div>
    </div>
  );
}

function LessonActionsA({
  lesson,
  index,
  total,
}: {
  lesson: TreeRowLessonFixture;
  index: number;
  total: number;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon-sm" aria-label={lessonMoveUpLabel(lesson.title)} disabled={isFirst(index)}>
          <ChevronUp aria-hidden className="size-4" />
        </Button>
        <Button type="button" variant="outline" size="icon-sm" aria-label={lessonMoveDownLabel(lesson.title)} disabled={isLast(index, total)}>
          <ChevronDown aria-hidden className="size-4" />
        </Button>
      </div>
      <div className="flex items-center gap-2 border-l border-border pl-2">
        <EditChaptersControl lesson={lesson} />
        <Button type="button" variant="outline" size="sm" aria-label={lessonPublishLabel(lesson.title, lesson.published)}>
          {lesson.published ? "ยกเลิกเผยแพร่" : "เผยแพร่"}
        </Button>
        <Button type="button" variant="outline" size="sm" aria-label={lessonRenameLabel(lesson.title)}>
          แก้ไขชื่อ
        </Button>
        <Button type="button" variant="destructive" size="sm" aria-label={lessonDeleteLabel(lesson.title)}>
          ลบ
        </Button>
      </div>
    </div>
  );
}

// v2: kebab menu — reorder + Edit chapters inline; publish/rename/delete tucked.
function SectionActionsB({
  section,
  index,
  total,
}: {
  section: TreeRowSectionFixture;
  index: number;
  total: number;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={sectionMoveUpLabel(section.title)} disabled={isFirst(index)}>
        <ChevronUp aria-hidden className="size-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={sectionMoveDownLabel(section.title)} disabled={isLast(index, total)}>
        <ChevronDown aria-hidden className="size-4" />
      </Button>
      <KebabMenu label={sectionKebabLabel(section.title)}>
        <MenuItemButton ariaLabel={sectionRenameLabel(section.title)}>แก้ไขชื่อ</MenuItemButton>
        <MenuItemButton ariaLabel={sectionDeleteLabel(section.title)} destructive>
          ลบ
        </MenuItemButton>
      </KebabMenu>
    </div>
  );
}

function LessonActionsB({
  lesson,
  index,
  total,
}: {
  lesson: TreeRowLessonFixture;
  index: number;
  total: number;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={lessonMoveUpLabel(lesson.title)} disabled={isFirst(index)}>
        <ChevronUp aria-hidden className="size-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={lessonMoveDownLabel(lesson.title)} disabled={isLast(index, total)}>
        <ChevronDown aria-hidden className="size-4" />
      </Button>
      <EditChaptersControl lesson={lesson} size="sm" />
      <KebabMenu label={lessonKebabLabel(lesson.title)}>
        <MenuItemButton ariaLabel={lessonPublishLabel(lesson.title, lesson.published)}>
          {lesson.published ? "ยกเลิกเผยแพร่" : "เผยแพร่"}
        </MenuItemButton>
        <MenuItemButton ariaLabel={lessonRenameLabel(lesson.title)}>แก้ไขชื่อ</MenuItemButton>
        <MenuItemButton ariaLabel={lessonDeleteLabel(lesson.title)} destructive>
          ลบ
        </MenuItemButton>
      </KebabMenu>
    </div>
  );
}

// v3: two-tier — reorder + Edit chapters stay primary/inline; everything else
// is secondary and only renders once the inline disclosure is opened.
function SectionActionsC({
  section,
  index,
  total,
}: {
  section: TreeRowSectionFixture;
  index: number;
  total: number;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon-sm" aria-label={sectionMoveUpLabel(section.title)} disabled={isFirst(index)}>
          <ChevronUp aria-hidden className="size-4" />
        </Button>
        <Button type="button" variant="outline" size="icon-sm" aria-label={sectionMoveDownLabel(section.title)} disabled={isLast(index, total)}>
          <ChevronDown aria-hidden className="size-4" />
        </Button>
      </div>
      <SecondaryDisclosure ariaLabel={sectionSecondaryLabel(section.title)}>
        <Button type="button" variant="outline" size="sm" aria-label={sectionRenameLabel(section.title)}>
          แก้ไขชื่อ
        </Button>
        <Button type="button" variant="destructive" size="sm" aria-label={sectionDeleteLabel(section.title)}>
          ลบ
        </Button>
      </SecondaryDisclosure>
    </div>
  );
}

function LessonActionsC({
  lesson,
  index,
  total,
}: {
  lesson: TreeRowLessonFixture;
  index: number;
  total: number;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon-sm" aria-label={lessonMoveUpLabel(lesson.title)} disabled={isFirst(index)}>
          <ChevronUp aria-hidden className="size-4" />
        </Button>
        <Button type="button" variant="outline" size="icon-sm" aria-label={lessonMoveDownLabel(lesson.title)} disabled={isLast(index, total)}>
          <ChevronDown aria-hidden className="size-4" />
        </Button>
      </div>
      <EditChaptersControl lesson={lesson} />
      <SecondaryDisclosure ariaLabel={lessonSecondaryLabel(lesson.title)}>
        <Button type="button" variant="outline" size="sm" aria-label={lessonPublishLabel(lesson.title, lesson.published)}>
          {lesson.published ? "ยกเลิกเผยแพร่" : "เผยแพร่"}
        </Button>
        <Button type="button" variant="outline" size="sm" aria-label={lessonRenameLabel(lesson.title)}>
          แก้ไขชื่อ
        </Button>
        <Button type="button" variant="destructive" size="sm" aria-label={lessonDeleteLabel(lesson.title)}>
          ลบ
        </Button>
      </SecondaryDisclosure>
    </div>
  );
}

// v4: kebab menu (v2's mechanism) applied inside v3's shell — mirrors
// SectionActionsB/LessonActionsB exactly, with one addition: the section
// kebab also carries a presentational "unpublish section" item (new
// scaffolding, no real logic — no section-level `published` field exists;
// publish/draft is lesson-level only, per F11). Ordered unpublish → rename →
// destructive-last (locked in the V4 refinements grill), matching how
// LessonActionsB orders publish before rename before delete.
function SectionActionsD({
  section,
  index,
  total,
}: {
  section: TreeRowSectionFixture;
  index: number;
  total: number;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={sectionMoveUpLabel(section.title)}
        disabled={isFirst(index)}
        onClick={(e) => e.stopPropagation()}
      >
        <ChevronUp aria-hidden className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={sectionMoveDownLabel(section.title)}
        disabled={isLast(index, total)}
        onClick={(e) => e.stopPropagation()}
      >
        <ChevronDown aria-hidden className="size-4" />
      </Button>
      <KebabMenu label={sectionKebabLabel(section.title)}>
        <MenuItemButton ariaLabel={sectionUnpublishLabel(section.title)}>ยกเลิกเผยแพร่</MenuItemButton>
        <MenuItemButton ariaLabel={sectionRenameLabel(section.title)}>แก้ไขชื่อ</MenuItemButton>
        <MenuItemButton ariaLabel={sectionDeleteLabel(section.title)} destructive>
          ลบ
        </MenuItemButton>
      </KebabMenu>
    </div>
  );
}

function LessonActionsD({
  lesson,
  index,
  total,
}: {
  lesson: TreeRowLessonFixture;
  index: number;
  total: number;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={lessonMoveUpLabel(lesson.title)} disabled={isFirst(index)}>
        <ChevronUp aria-hidden className="size-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={lessonMoveDownLabel(lesson.title)} disabled={isLast(index, total)}>
        <ChevronDown aria-hidden className="size-4" />
      </Button>
      <EditChaptersControl lesson={lesson} size="sm" />
      <KebabMenu label={lessonKebabLabel(lesson.title)}>
        <MenuItemButton ariaLabel={lessonPublishLabel(lesson.title, lesson.published)}>
          {lesson.published ? "ยกเลิกเผยแพร่" : "เผยแพร่"}
        </MenuItemButton>
        <MenuItemButton ariaLabel={lessonRenameLabel(lesson.title)}>แก้ไขชื่อ</MenuItemButton>
        <MenuItemButton ariaLabel={lessonDeleteLabel(lesson.title)} destructive>
          ลบ
        </MenuItemButton>
      </KebabMenu>
    </div>
  );
}

// ── whole-board renders — one per direction, sharing nothing but the copy
// builders and the non-axis fragments above. ────────────────────────────────

// v1 — card-in-card: section is a bordered card; lessons nest inside it.
function TreeRowVariantA({ course }: TreeRowVariantProps) {
  return (
    <ul className="space-y-4">
      {course.sections.map((section, sectionIndex) => (
        <li key={section.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="min-w-0 break-words font-heading font-semibold tracking-tight">{section.title}</h3>
            <SectionActionsA section={section} index={sectionIndex} total={course.sections.length} />
          </div>

          <ul className="space-y-2 pl-4">
            {section.lessons.map((lesson, lessonIndex) => (
              <li key={lesson.id} className="space-y-2 rounded-lg border border-border/60 bg-background px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words text-sm">{lesson.title}</span>
                    <DurationLabel seconds={lesson.durationSeconds} />
                    <DraftBadge published={lesson.published} />
                  </div>
                  <LessonActionsA lesson={lesson} index={lessonIndex} total={section.lessons.length} />
                </div>
                <UploadChip lesson={lesson} />
              </li>
            ))}
          </ul>

          <div className="pl-4">
            <AddLessonForm section={section} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// v2 — flat divider list: sections lose the box; lessons get a left accent rule.
function TreeRowVariantB({ course }: TreeRowVariantProps) {
  return (
    <div className="space-y-6">
      {course.sections.map((section, sectionIndex) => (
        <div key={section.id}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2">
            <h3 className="min-w-0 break-words font-heading font-semibold tracking-tight">{section.title}</h3>
            <SectionActionsB section={section} index={sectionIndex} total={course.sections.length} />
          </div>

          <ul className="divide-y divide-border">
            {section.lessons.map((lesson, lessonIndex) => (
              <li key={lesson.id} className="space-y-2 border-l-2 border-border py-3 pl-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words text-sm">{lesson.title}</span>
                    <DurationLabel seconds={lesson.durationSeconds} />
                    <DraftBadge published={lesson.published} />
                  </div>
                  <LessonActionsB lesson={lesson} index={lessonIndex} total={section.lessons.length} />
                </div>
                <UploadStrip lesson={lesson} />
              </li>
            ))}
          </ul>

          <div className="pl-4 pt-3">
            <AddLessonForm section={section} />
          </div>
        </div>
      ))}
    </div>
  );
}

// v3 — hybrid hierarchy: soft tinted section band; deep-indented lesson cards
// on a connecting rail.
function TreeRowVariantC({ course }: TreeRowVariantProps) {
  return (
    <div className="space-y-6">
      {course.sections.map((section, sectionIndex) => (
        <div key={section.id} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary/60 px-4 py-3">
            <h3 className="min-w-0 break-words font-heading font-semibold tracking-tight">{section.title}</h3>
            <SectionActionsC section={section} index={sectionIndex} total={course.sections.length} />
          </div>

          <ul className="space-y-2 border-l border-border pl-5">
            {section.lessons.map((lesson, lessonIndex) => (
              <li key={lesson.id} className="space-y-2 rounded-lg border border-border bg-card p-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words text-sm">{lesson.title}</span>
                    <DurationLabel seconds={lesson.durationSeconds} />
                    <DraftBadge published={lesson.published} />
                    <UploadPill lesson={lesson} />
                  </div>
                  <LessonActionsC lesson={lesson} index={lessonIndex} total={section.lessons.length} />
                </div>
              </li>
            ))}
          </ul>

          <div className="pl-5">
            <AddLessonForm section={section} />
          </div>
        </div>
      ))}
    </div>
  );
}

// v4 — composite: v2's kebab actions (section AND lesson rows) + v1's
// UploadChip on its own line + v3's shell (tinted section band, carded
// lessons on a connecting rail) + a NEW per-section collapse. The band's
// "flex items-center gap-2" chevron slot is owned by SectionCollapse, not
// this component (frozen API, not modified for V4), so the tinted band wraps
// the title+actions cluster exactly as it did in v3, sitting to the right of
// an unbanded chevron toggle rather than fully enclosing it.
function TreeRowVariantD({ course }: TreeRowVariantProps) {
  return (
    <div className="space-y-6">
      {course.sections.map((section, sectionIndex) => (
        <SectionCollapse
          key={section.id}
          triggerLabel={sectionCollapseLabel(section.title)}
          header={
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary/60 px-4 py-3">
              <h3 className="min-w-0 break-words font-heading font-semibold tracking-tight">{section.title}</h3>
              <SectionActionsD section={section} index={sectionIndex} total={course.sections.length} />
            </div>
          }
        >
          <div className="space-y-3 pt-3">
            <ul className="space-y-2 border-l border-border pl-5">
              {section.lessons.map((lesson, lessonIndex) => (
                <li key={lesson.id} className="space-y-2 rounded-lg border border-border bg-card p-3 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words text-sm">{lesson.title}</span>
                      <DurationLabel seconds={lesson.durationSeconds} />
                      <DraftBadge published={lesson.published} />
                    </div>
                    <LessonActionsD lesson={lesson} index={lessonIndex} total={section.lessons.length} />
                  </div>
                  <UploadChip lesson={lesson} />
                </li>
              ))}
            </ul>

            <div className="pl-5">
              <AddLessonForm section={section} />
            </div>
          </div>
        </SectionCollapse>
      ))}
    </div>
  );
}

export const treeRowVariants: TreeRowVariant[] = [
  {
    id: "v1",
    name: "แถวปุ่มเต็ม",
    blurb:
      "ปุ่มทุกการกระทำแสดงตลอดเวลา จัดกลุ่มด้วยเส้นแบ่ง (เรียงลำดับ | เนื้อหา | ลบ) — สถานะอัปโหลดเป็นชิปฝังในแถว บทเป็นการ์ด บทเรียนซ้อนอยู่ข้างใน",
    Component: TreeRowVariantA,
  },
  {
    id: "v2",
    name: "เมนูจุดไข่ปลา",
    blurb:
      "เหลือเรียงลำดับ + แก้ไขบทในวิดีโอไว้นอกเมนู ส่วนเผยแพร่/แก้ไขชื่อ/ลบเก็บในเมนูจุดไข่ปลา — สถานะอัปโหลดเป็นแถบสื่อแยกต่างหาก บทไม่มีกรอบ บทเรียนเป็นรายการเรียบมีเส้นข้าง",
    Component: TreeRowVariantB,
  },
  {
    id: "v3",
    name: "สองชั้น: หลักนอก รองซ่อน",
    blurb:
      "เรียงลำดับ + แก้ไขบทในวิดีโอเป็นคำสั่งหลักอยู่นอกเสมอ ส่วนเผยแพร่/แก้ไขชื่อ/ลบกางออกเมื่อกดตัวเลือกเพิ่มเติม — สถานะอัปโหลดเป็นพิลล์กะทัดรัดข้างชื่อ บทเป็นแถบสีนุ่ม บทเรียนเป็นการ์ดซ้อนลึกบนราวเชื่อม",
    Component: TreeRowVariantC,
  },
  {
    id: "v4",
    name: "ยุบ/ขยายบท + เมนูจุดไข่ปลา",
    blurb:
      "รวมร่าง: เมนูจุดไข่ปลาของ v2 (ทั้งบทและบทเรียน) + ชิปสถานะอัปโหลดของ v1 แยกบรรทัดใต้ชื่อ + โครงของ v3 (แถบสีนุ่ม, การ์ดบทเรียนบนราวเชื่อม) — เพิ่มปุ่มยุบ/ขยายรายบท ย่อทั้งบท (บทเรียน + ฟอร์มเพิ่มบทเรียน) ไว้ในคลิกเดียว",
    Component: TreeRowVariantD,
  },
];
