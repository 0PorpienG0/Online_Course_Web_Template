/**
 * Admin course-EDITOR page composition — three genuinely different directions
 * for the WIDE workbench, all built on the decided TABBED frame (Content /
 * Details / Students / Danger — mechanism already locked; see this board's
 * page.tsx header). What's undecided and explored here:
 *
 *   1. Tab PRESENTATION/anatomy — v1 underline, v2 pill/segmented, v3
 *      vertical rail. Each reskins the shared `Tabs` primitive
 *      (shared/ui/tabs.tsx) via className rather than forking it.
 *   2. Content-tab internal LAYOUT at the new width — v1 single column, v2
 *      content+aside split, v3 rail-adjacent single column with a local
 *      in-tab header row.
 *   3. PreviewAsStudent PLACEMENT — the one open loose end this board must
 *      settle. Each variant makes a different, defensible call:
 *        v1 — a persistent editor-header action, always visible above the
 *             tabs regardless of which tab is active (it previews the
 *             CONTENT students see, but the control itself isn't buried).
 *        v2 — lives inside the Content tab, as a standing aside card next
 *             to the tree (a Content-tab concern, surfaced where the content
 *             actually is).
 *        v3 — lives inside the Content tab's own local header row, inline
 *             with a "เนื้อหาคอร์ส" heading (same Content-tab home as v2, but
 *             woven into the tab's chrome rather than pulled into a sidebar).
 *   4. Editor HEADER chrome — v1 minimal one-row bar; v2 richer (back link +
 *      meta line: enrollment, slug, price); v3 slimmest (title + status
 *      only — the rail itself carries most of the wayfinding).
 *
 * STAND-IN CHOICE (documented, per the task brief): every tab body below is
 * a lightweight, full-Thai-copy STAND-IN, not the real CourseEditorForm /
 * CourseTreeEditor / CourseRoster / CourseDeleteSection. Those are "use
 * client" components wired to live server actions (updateCourseAction,
 * revokeEnrollmentAction, deleteCourseAction, the T5 content-node actions…)
 * — firing real mutations from an unlisted composition board is undesirable,
 * and the real components' copy is still English (a separate migration this
 * board doesn't own). The stand-ins are structurally faithful (same fields,
 * same table columns, same danger-zone confirm-to-delete shape) so the
 * WIDTH/LAYOUT judgment this board exists for is still fair. The content
 * TREE is intentionally simple (a couple of sections/lessons as plain rows)
 * — tree ROW anatomy is a separate composite decided by another agent in
 * parallel; this board only needs enough structure to judge the tab's layout
 * at width, not to pre-empt that decision.
 *
 * All three variants share one fixture (course-editor's `_fixtures.ts`) and
 * the same four Thai tab labels (`TAB_LABEL` below), so a reviewer comparing
 * them side by side is only ever judging composition, never data drift.
 */
import Link from "next/link";

import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";

import type { CourseEditorFixture, FixtureSection, FixtureStudent } from "../_fixtures";
import type { CourseEditorVariant, CourseEditorVariantProps } from "./types";

// Identical across every variant — a reviewer must never wonder whether a
// wording difference is itself the thing being judged.
const TAB_LABEL = {
  content: "เนื้อหา",
  details: "รายละเอียด",
  students: "นักเรียน",
  danger: "โซนอันตราย",
} as const;

const textareaClassName =
  "flex min-h-24 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none";

const selectClassName =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm shadow-sm focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none";

// ── shared fragments, reused by every variant ─────────────────────────────

function StatusBadge({ published }: { published: boolean }) {
  return (
    <Badge intent={published ? "accent" : "neutral"}>
      {published ? "เผยแพร่แล้ว" : "ฉบับร่าง"}
    </Badge>
  );
}

/** The one control this board exists to place. `testId` records WHERE each
 * variant chose to put it, so the behavioral test can assert placement
 * without depending on layout classnames. */
function PreviewButton({ testId, className }: { testId: string; className?: string }) {
  return (
    <Button type="button" variant="outline" size="sm" data-testid={testId} className={className}>
      ดูตัวอย่างในมุมนักเรียน
    </Button>
  );
}

function ContentTreeStandIn({ sections }: { sections: FixtureSection[] }) {
  return (
    <div className="space-y-4">
      {sections.map((section) => (
        <div key={section.id} className="rounded-lg border border-border bg-card">
          <div className="border-b border-border px-4 py-2.5">
            <h4 className="font-heading text-sm font-semibold tracking-tight">{section.title}</h4>
          </div>
          <ul className="divide-y divide-border">
            {section.lessons.map((lesson) => (
              <li
                key={lesson.id}
                className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <span className="min-w-0 truncate text-foreground">{lesson.title}</span>
                <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                  {lesson.hasVideo && <span className="tabular-nums">{lesson.durationLabel}</span>}
                  <Badge intent={lesson.published ? "accent" : "neutral"}>
                    {lesson.published ? "เผยแพร่แล้ว" : "ฉบับร่าง"}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function DetailsStandIn({ course }: { course: CourseEditorFixture }) {
  return (
    <div className="max-w-xl space-y-6">
      <div className="space-y-1.5">
        <label htmlFor="ed-title" className="text-sm font-medium">
          ชื่อคอร์ส
        </label>
        <Input id="ed-title" defaultValue={course.title} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="ed-slug" className="text-sm font-medium">
          สลัก (slug)
        </label>
        <Input id="ed-slug" defaultValue={course.slug} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="ed-desc" className="text-sm font-medium">
          คำอธิบาย
        </label>
        <textarea id="ed-desc" defaultValue={course.description} className={textareaClassName} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="ed-price" className="text-sm font-medium">
            ราคา (บาท)
          </label>
          <Input
            id="ed-price"
            type="number"
            defaultValue={course.priceTHB === null ? "" : String(course.priceTHB)}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ed-cap" className="text-sm font-medium">
            เพดานเวลาดู (ชั่วโมง)
          </label>
          <Input
            id="ed-cap"
            type="number"
            placeholder="ไม่จำกัด"
            defaultValue={course.watchTimeCapHours === null ? "" : String(course.watchTimeCapHours)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="ed-access" className="text-sm font-medium">
          นโยบายการเข้าถึง
        </label>
        <select id="ed-access" defaultValue={course.accessType} className={selectClassName}>
          <option value="lifetime">ตลอดชีพ</option>
          <option value="duration">จำกัดระยะเวลา</option>
        </select>
      </div>

      {course.accessType === "duration" && (
        <div className="space-y-1.5">
          <label htmlFor="ed-duration" className="text-sm font-medium">
            ระยะเวลาการเข้าถึง (วัน)
          </label>
          <Input
            id="ed-duration"
            type="number"
            defaultValue={course.durationDays === null ? "" : String(course.durationDays)}
          />
        </div>
      )}

      <Button type="button">บันทึกการเปลี่ยนแปลง</Button>
    </div>
  );
}

function StudentsStandIn({ students }: { students: FixtureStudent[] }) {
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">
        นักเรียน (<span className="tabular-nums">{students.length}</span>)
      </h3>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-border bg-secondary text-left text-muted-foreground">
              <th scope="col" className="px-3 py-2 font-medium">
                ชื่อ
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                อีเมล
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                วันที่ลงทะเบียน
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                วันหมดอายุ
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                เวลาดูที่ใช้ไป
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                <span className="sr-only">การกระทำ</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {students.map((s) => (
              <tr key={s.id}>
                <td className="min-w-0 px-3 py-2 font-medium">
                  <span className="block truncate">{s.name}</span>
                </td>
                <td className="min-w-0 px-3 py-2 text-muted-foreground">
                  <span className="block truncate">{s.email}</span>
                </td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums">{s.enrolledAtLabel}</td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums">{s.expiryLabel}</td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums">{s.watchUsedLabel}</td>
                <td className="px-3 py-2 text-right">
                  <Button type="button" variant="outline" size="sm">
                    เพิกถอน
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DangerStandIn({ title, enrollmentCount }: { title: string; enrollmentCount: number }) {
  return (
    <div className="max-w-xl space-y-4 rounded-xl border border-destructive/30 bg-destructive/5 p-6">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-destructive">โซนอันตราย</h3>
        <p className="text-sm text-muted-foreground">
          การลบคอร์สนี้จะลบผู้เรียนที่ลงทะเบียนไว้ <span className="tabular-nums">{enrollmentCount}</span> คน
          พร้อมความคืบหน้าทั้งหมด การกระทำนี้ไม่สามารถย้อนกลับได้
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="ed-confirm" className="text-sm font-medium">
          พิมพ์ <span className="font-semibold">{title}</span> เพื่อยืนยัน
        </label>
        <Input id="ed-confirm" />
      </div>

      <Button type="button" variant="destructive">
        ลบคอร์ส
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// v1 — "เส้นใต้ต่อเนื่อง" (continuous underline)
//
// Tab treatment: the Tabs primitive's default horizontal underline skin, un-
// touched — the calmest, least-invented option. Content-tab layout: single
// column, full width (the tree is the only thing in the tab). Preview:
// PERSISTENT editor-header action, always visible above the tabs regardless
// of which one is active — argues that "see what a student sees" is a
// page-level action, not a Content-tab-scoped one. Header: minimal one-row
// bar (title + status + the Preview button). Width: max-w-5xl — a single
// column doesn't need the full workbench width.
// ---------------------------------------------------------------------------

function EditorUnderlineVariant({ course }: CourseEditorVariantProps) {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-xl font-semibold tracking-tight break-words">
              {course.title}
            </h2>
            <StatusBadge published={course.published} />
          </div>
          <p className="text-sm text-muted-foreground">/{course.slug}</p>
        </div>
        <PreviewButton testId="editor-header-preview" />
      </header>

      <Tabs defaultValue="content">
        <TabsList>
          <TabsTrigger value="content">{TAB_LABEL.content}</TabsTrigger>
          <TabsTrigger value="details">{TAB_LABEL.details}</TabsTrigger>
          <TabsTrigger value="students">{TAB_LABEL.students}</TabsTrigger>
          <TabsTrigger value="danger">{TAB_LABEL.danger}</TabsTrigger>
        </TabsList>

        <TabsContent value="content" className="pt-6" data-testid="panel-content">
          <ContentTreeStandIn sections={course.sections} />
        </TabsContent>
        <TabsContent value="details" className="pt-6" data-testid="panel-details">
          <DetailsStandIn course={course} />
        </TabsContent>
        <TabsContent value="students" className="pt-6" data-testid="panel-students">
          <StudentsStandIn students={course.students} />
        </TabsContent>
        <TabsContent value="danger" className="pt-6" data-testid="panel-danger">
          <DangerStandIn title={course.title} enrollmentCount={course.enrollmentCount} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ---------------------------------------------------------------------------
// v2 — "แท็บแบบเม็ดยา" (pill / segmented)
//
// Tab treatment: a segmented pill track (bg-muted rail, active pill gets
// DESIGN's brand-soft active-state fill — the same token the vertical rail
// uses, applied to a horizontal pill instead of a side list) — reskinned via
// className per the primitive's documented contract, keeping
// orientation="horizontal" so arrow-key navigation still matches the visual
// direction. Content-tab layout: content+aside split — the tree leads, a
// standing aside carries Preview alongside a one-line "what this is" note.
// Preview: lives INSIDE the Content tab as that aside card — argues Preview
// is a Content-tab concern, surfaced where the content actually lives, not
// global chrome. Header: richest — back link, larger title, a meta line
// (enrollment count, slug, price) that the other two omit. Width: max-w-6xl,
// the full workbench — the aside needs the room.
// ---------------------------------------------------------------------------

function EditorPillVariant({ course }: CourseEditorVariantProps) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header className="space-y-3 border-b border-border pb-5">
        <Link
          href="/admin/courses"
          className="text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          ← กลับไปหน้าคอร์สทั้งหมด
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-heading text-2xl font-semibold tracking-tight break-words">
            {course.title}
          </h2>
          <StatusBadge published={course.published} />
        </div>
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
          <span>
            <span className="tabular-nums">{course.enrollmentCount}</span> ผู้เรียน
          </span>
          <span aria-hidden>·</span>
          <span>/{course.slug}</span>
          {course.priceTHB !== null && (
            <>
              <span aria-hidden>·</span>
              <span>
                <span className="tabular-nums">{course.priceTHB.toLocaleString("th-TH")}</span> บาท
              </span>
            </>
          )}
        </p>
      </header>

      <Tabs defaultValue="content">
        <TabsList className="w-fit rounded-full border-b-0 bg-muted p-1">
          <TabsTrigger
            value="content"
            className="rounded-full border-b-0 px-4 data-[state=active]:bg-brand-soft data-[state=active]:shadow-sm"
          >
            {TAB_LABEL.content}
          </TabsTrigger>
          <TabsTrigger
            value="details"
            className="rounded-full border-b-0 px-4 data-[state=active]:bg-brand-soft data-[state=active]:shadow-sm"
          >
            {TAB_LABEL.details}
          </TabsTrigger>
          <TabsTrigger
            value="students"
            className="rounded-full border-b-0 px-4 data-[state=active]:bg-brand-soft data-[state=active]:shadow-sm"
          >
            {TAB_LABEL.students}
          </TabsTrigger>
          <TabsTrigger
            value="danger"
            className="rounded-full border-b-0 px-4 data-[state=active]:bg-brand-soft data-[state=active]:shadow-sm"
          >
            {TAB_LABEL.danger}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="content" className="pt-6" data-testid="panel-content">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
            <ContentTreeStandIn sections={course.sections} />
            <aside
              className="h-fit space-y-3 rounded-lg border border-border bg-card p-4"
              data-testid="content-aside"
            >
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">ตัวอย่างสำหรับนักเรียน</h3>
                <p className="text-sm text-muted-foreground">
                  ดูหน้าคอร์สนี้ในมุมมองของนักเรียนที่ลงทะเบียนแล้ว
                </p>
              </div>
              <PreviewButton testId="content-aside-preview" className="w-full" />
            </aside>
          </div>
        </TabsContent>
        <TabsContent value="details" className="pt-6" data-testid="panel-details">
          <DetailsStandIn course={course} />
        </TabsContent>
        <TabsContent value="students" className="pt-6" data-testid="panel-students">
          <StudentsStandIn students={course.students} />
        </TabsContent>
        <TabsContent value="danger" className="pt-6" data-testid="panel-danger">
          <DangerStandIn title={course.title} enrollmentCount={course.enrollmentCount} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ---------------------------------------------------------------------------
// v3 — "รางแนวตั้ง" (vertical rail)
//
// Tab treatment: the Tabs primitive's built-in vertical rail
// (orientation="vertical") — a segmented list down the left edge, brand-soft
// active fill, correct Up/Down roving-focus semantics for free. Content-tab
// layout: the rail itself carries the tab identity, so the content area
// stays a single column — but the Content tab grows its OWN local header row
// (a "เนื้อหาคอร์ส" heading) rather than inheriting the page header's
// identity. Preview: lives in that Content-tab LOCAL header, inline with its
// heading — a third distinct placement (not global chrome, not a sidebar
// aside; woven into the tab's own chrome). Header: slimmest of the three —
// title + status only, no meta line — because the rail plus the Content
// tab's local header now carry the wayfinding the other variants put up top.
// Width: max-w-6xl — the rail's fixed width plus a comfortable content
// column needs the room.
// ---------------------------------------------------------------------------

function EditorRailVariant({ course }: CourseEditorVariantProps) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <header className="flex flex-wrap items-center gap-2 pb-2">
        <h2 className="font-heading text-lg font-semibold tracking-tight break-words">
          {course.title}
        </h2>
        <StatusBadge published={course.published} />
      </header>

      <Tabs defaultValue="content" orientation="vertical">
        <TabsList className="w-48 shrink-0">
          <TabsTrigger value="content">{TAB_LABEL.content}</TabsTrigger>
          <TabsTrigger value="details">{TAB_LABEL.details}</TabsTrigger>
          <TabsTrigger value="students">{TAB_LABEL.students}</TabsTrigger>
          <TabsTrigger value="danger">{TAB_LABEL.danger}</TabsTrigger>
        </TabsList>

        <TabsContent value="content" className="min-w-0 flex-1" data-testid="panel-content">
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-3"
            data-testid="content-local-header"
          >
            <h3 className="font-heading text-base font-semibold tracking-tight">เนื้อหาคอร์ส</h3>
            <PreviewButton testId="content-local-preview" />
          </div>
          <ContentTreeStandIn sections={course.sections} />
        </TabsContent>
        <TabsContent value="details" className="min-w-0 flex-1" data-testid="panel-details">
          <DetailsStandIn course={course} />
        </TabsContent>
        <TabsContent value="students" className="min-w-0 flex-1" data-testid="panel-students">
          <StudentsStandIn students={course.students} />
        </TabsContent>
        <TabsContent value="danger" className="min-w-0 flex-1" data-testid="panel-danger">
          <DangerStandIn title={course.title} enrollmentCount={course.enrollmentCount} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export const editorCompositionVariants: CourseEditorVariant[] = [
  {
    id: "v1",
    name: "เส้นใต้ต่อเนื่อง",
    blurb:
      "แท็บเส้นใต้แบบมาตรฐาน · เนื้อหาแบบคอลัมน์เดียว · ปุ่มดูตัวอย่างอยู่ในส่วนหัวถาวร (เห็นได้ทุกแท็บ)",
    Component: EditorUnderlineVariant,
  },
  {
    id: "v2",
    name: "แท็บแบบเม็ดยา",
    blurb:
      "แท็บทรงเม็ดยาบนราง · แท็บเนื้อหาแยกเป็นเนื้อหาหลัก+แถบข้าง · ปุ่มดูตัวอย่างอยู่ในแถบข้างของแท็บเนื้อหา",
    Component: EditorPillVariant,
  },
  {
    id: "v3",
    name: "รางแนวตั้ง",
    blurb:
      "แท็บรางแนวตั้งด้านซ้าย · แท็บเนื้อหามีหัวข้อย่อยของตัวเอง · ปุ่มดูตัวอย่างอยู่ในหัวข้อย่อยของแท็บเนื้อหา",
    Component: EditorRailVariant,
  },
];
