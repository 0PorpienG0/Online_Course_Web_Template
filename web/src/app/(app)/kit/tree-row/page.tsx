import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { resolveIsStaff } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";
import { SectionHeading } from "@/shared/ui/section-heading";

import { treeRowCourseFixture } from "./_fixtures";
import { treeRowVariants } from "./_variants/tree-row-variants";

// Course tree-editor ROW-ANATOMY variant board — UNLISTED review route
// (component-first pick-and-lock method). Deliberately absent from every
// nav; guarded by kit-tree-row-surface.test.ts. Mirrors
// src/app/(app)/kit/admin-courses/page.tsx.
//
// This is a REAL route inside the REAL (app) shell, not an HTML prototype —
// the axis under review (action-cluster arrangement, upload-state
// treatment, section/lesson hierarchy) is only judged fairly against the
// real primitives (Button, Badge) at real width. The tree itself
// (features/admin/ui/course-tree-editor.tsx) is untouched: this board
// reproduces its exact anatomy — every action, every aria-label, every
// upload state — from static fixtures, with no real TUS upload or server
// round-trip wired up.
//
// Staff-only: the (app) layout already gates on a session, and this adds
// the staff check. A student who guesses the URL lands on the dashboard.

export const metadata: Metadata = {
  title: "ผังตัวเลือก — แถวบทและบทเรียน",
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
    <div className="space-y-3 rounded-lg border border-border p-4">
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

export default async function TreeRowKitBoardPage() {
  const { user } = await requireSession();
  if (!(await resolveIsStaff(user.id))) redirect("/");

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-10 px-4 py-12 pb-24 sm:px-6">
      <header className="space-y-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          ผังตัวเลือก — แถวบทและบทเรียนในตัวจัดการเนื้อหาคอร์ส
        </h1>
        <p className="text-sm text-muted-foreground">
          เปรียบเทียบ 3 แนวทางการจัดกลุ่มปุ่มคำสั่ง, การแสดงสถานะอัปโหลดวิดีโอ และลำดับชั้นบท/บทเรียน
          — ก่อนเลือกทิศทางที่จะใช้จริงในตัวจัดการเนื้อหาคอร์ส (Content tab)
        </p>
      </header>

      <section className="space-y-4">
        <div className="space-y-1">
          <SectionHeading>แถวบทและบทเรียน (Course tree row anatomy)</SectionHeading>
          <p className="text-sm text-muted-foreground">
            ทุกแนวทางแสดงข้อมูลชุดเดียวกันจากบท 1 ที่ครบทุกสถานะอัปโหลดวิดีโอ (ยังไม่มีวิดีโอ /
            กำลังเตรียม / กำลังอัปโหลด / กำลังประมวลผล / อัปโหลดล้มเหลว / วิดีโอพร้อมใช้งาน ทั้งแบบ
            เผยแพร่แล้วและฉบับร่าง) — ต่างกันที่การจัดวางเท่านั้น
          </p>
        </div>
        <div className="space-y-8">
          {treeRowVariants.map(({ id, name, blurb, Component }) => (
            <VariantFrame key={id} id={id} name={name} blurb={blurb}>
              <Component course={treeRowCourseFixture} />
            </VariantFrame>
          ))}
        </div>
      </section>
    </main>
  );
}
