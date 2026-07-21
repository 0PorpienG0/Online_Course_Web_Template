import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { deriveAdminCourseListItem } from "@/features/admin/admin-course-list-core";
import { resolveIsStaff } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";
import { SectionHeading } from "@/shared/ui/section-heading";

import { adminCourseListFixtures } from "./_fixtures";
import { courseListVariants } from "./_variants/course-list-variants";

// Admin course-LIST variant board — UNLISTED review route (component-first
// pick-and-lock method). Deliberately absent from every nav; guarded by
// kit-admin-courses-surface.test.ts. Mirrors src/app/(app)/kit/course/page.tsx.
//
// This is a REAL route inside the REAL (app) shell, not an HTML prototype —
// the axis under review (table vs row vs card) is only judged fairly at real
// width, against the real fixture set, all three variants sharing one derive
// so they can never disagree about the numbers they're being compared on.
// Renders at max-w-6xl: a wide workbench, not the narrow form column the
// rest of /admin uses.
//
// Staff-only: the (app) layout already gates on a session, and this adds the
// staff check. A student who guesses the URL lands on the dashboard.

export const metadata: Metadata = {
  title: "Admin course list — variant board",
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

export default async function AdminCoursesKitBoardPage({
  searchParams,
}: PageProps<"/kit/admin-courses">) {
  const { user } = await requireSession();
  if (!(await resolveIsStaff(user.id))) redirect("/");

  const { teacher } = await searchParams;
  // ?teacher=1 flips the board to the teacher perspective (own-courses list,
  // no teacher column/line) — the admin perspective (teacher column visible)
  // is the default, since multi-teacher visibility is the reason this column
  // exists at all.
  const showTeacher = teacher !== "1";

  // One derive, shared by every variant on the board: two directions side by
  // side must never disagree about the numbers they are being compared on.
  const items = adminCourseListFixtures.map(deriveAdminCourseListItem);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-12 pb-24 sm:px-6">
      <header className="space-y-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          ผังตัวเลือก — รายการคอร์ส (แอดมิน)
        </h1>
        <p className="text-sm text-muted-foreground">
          เปรียบเทียบ 3 แนวทางการนำเสนอรายการคอร์สทั้งหมด — ตาราง / แถวรายการ / การ์ด —
          บนโครงจริงของแอปที่ความกว้างเต็มที่ (max-w-6xl) เพื่อเลือกผู้ชนะ
        </p>

        {/* Perspective toggle — every variant must survive both the admin
            view (teacher column shown) and the teacher's own-courses view
            (teacher column omitted entirely). */}
        <div className="flex flex-wrap gap-2 pt-1">
          <a
            href="?"
            aria-current={showTeacher ? "true" : undefined}
            className={
              showTeacher
                ? "rounded-lg border border-border bg-primary px-3 py-1.5 text-sm text-primary-foreground"
                : "rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            }
          >
            มุมมองแอดมิน (เห็นคอลัมน์ครูผู้สอน)
          </a>
          <a
            href="?teacher=1"
            aria-current={!showTeacher ? "true" : undefined}
            className={
              !showTeacher
                ? "rounded-lg border border-border bg-primary px-3 py-1.5 text-sm text-primary-foreground"
                : "rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            }
          >
            มุมมองครูผู้สอน (ไม่แสดงคอลัมน์ครูผู้สอน)
          </a>
        </div>
      </header>

      <section className="space-y-4">
        <div className="space-y-1">
          <SectionHeading>รายการคอร์ส (Admin course list)</SectionHeading>
          <p className="text-sm text-muted-foreground">
            แกนที่ต้องตัดสิน: การ์ด vs แถว vs แถวตาราง — หน่วยที่ตัดสินคือการนำเสนอทั้งรายการ
            ไม่ใช่การจัดวางหน้า
          </p>
        </div>
        <div className="space-y-6">
          {courseListVariants.map(({ id, name, blurb, Component }) => (
            <VariantFrame key={id} id={id} name={name} blurb={blurb}>
              <Component items={items} showTeacher={showTeacher} />
            </VariantFrame>
          ))}
        </div>
      </section>
    </main>
  );
}
