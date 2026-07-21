import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { resolveIsStaff } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";
import { SectionHeading } from "@/shared/ui/section-heading";

import { courseEditorFixture } from "./_fixtures";
import { editorCompositionVariants } from "./_variants/editor-composition-variants";

// Admin course-EDITOR composition variant board — UNLISTED review route
// (component-first pick-and-lock method). Deliberately absent from every
// nav; guarded by kit-course-editor-surface.test.ts. Mirrors
// src/app/(app)/kit/admin-courses/page.tsx.
//
// This is a REAL route inside the REAL (app) shell, not an HTML prototype —
// the wide-workbench tab composition this board settles is only judged
// fairly at real width, against the real fixture, all three variants
// sharing one fixture so they can never disagree about the facts they're
// being compared on.
//
// The tab MECHANISM is already decided (tabs, not scroll — Content/Details/
// Students/Danger). This board explores what's still open: tab
// PRESENTATION (underline / pill / vertical rail), the Content tab's
// internal layout at width, and where PreviewAsStudent lives — the one
// loose end this board exists to settle.
//
// Staff-only: the (app) layout already gates on a session, and this adds
// the staff check. A student who guesses the URL lands on the dashboard.

export const metadata: Metadata = {
  title: "ผังตัวเลือก — หน้าแก้ไขคอร์ส (แอดมิน)",
};

function VariantFrame({
  id,
  name,
  blurb,
  children,
}: {
  id: string;
  name: string;
  blurb: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4 rounded-lg border border-border p-4">
      <div className="space-y-0.5">
        <p className="font-heading text-sm font-semibold tracking-tight">
          <span className="text-muted-foreground tabular-nums">{id}</span> · {name}
        </p>
        <p className="text-sm text-muted-foreground">{blurb}</p>
      </div>
      {children}
    </div>
  );
}

export default async function CourseEditorKitBoardPage({}: PageProps<"/kit/course-editor">) {
  const { user } = await requireSession();
  if (!(await resolveIsStaff(user.id))) redirect("/");

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-12 pb-24 sm:px-6">
      <header className="space-y-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          ผังตัวเลือก — หน้าแก้ไขคอร์ส (แอดมิน)
        </h1>
        <p className="text-sm text-muted-foreground">
          กรอบแท็บ (เนื้อหา / รายละเอียด / นักเรียน / โซนอันตราย) ตัดสินใจแล้ว — สิ่งที่ยังต้องเลือกคือ
          รูปแบบแท็บ การจัดวางภายในแท็บเนื้อหาที่ความกว้างใหม่ และตำแหน่งของปุ่ม
          &ldquo;ดูตัวอย่างในมุมนักเรียน&rdquo; เปรียบเทียบ 3 แนวทางบนโครงจริงของแอปที่ความกว้างเต็มที่
          เพื่อเลือกผู้ชนะ
        </p>
      </header>

      <section className="space-y-4">
        <div className="space-y-1">
          <SectionHeading>หน้าแก้ไขคอร์ส (Admin course editor)</SectionHeading>
          <p className="text-sm text-muted-foreground">
            แกนที่ต้องตัดสิน: รูปแบบแท็บ (เส้นใต้ / เม็ดยา / รางแนวตั้ง), การจัดวางแท็บเนื้อหา,
            และตำแหน่งปุ่มดูตัวอย่าง — หน่วยที่ตัดสินคือการประกอบทั้งหน้า ไม่ใช่ทีละบล็อก
          </p>
        </div>
        <div className="space-y-8">
          {editorCompositionVariants.map(({ id, name, blurb, Component }) => (
            <VariantFrame key={id} id={id} name={name} blurb={blurb}>
              <Component course={courseEditorFixture} />
            </VariantFrame>
          ))}
        </div>
      </section>
    </main>
  );
}
