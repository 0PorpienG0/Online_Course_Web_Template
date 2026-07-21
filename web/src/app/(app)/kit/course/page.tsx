import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { resolveIsStaff } from "@/features/admin/viewer-role.server";
import { requireSession } from "@/features/auth/session-guard.server";
import { SectionHeading } from "@/shared/ui/section-heading";

import { courseHomeFixtures } from "./_fixtures";
import { deriveCourseHomeView } from "./_derive";
import { courseHeaderVariants } from "./_variants/course-header-variants";
import { courseOutlineVariants } from "./_variants/course-outline-variants";
import { watchBudgetVariants } from "./_variants/watch-budget-variants";

// Course-home variant board — UNLISTED review route (Phase 5, locked decision
// Q6). Deliberately absent from every nav; guarded by kit-course-surface.test.ts
// and the sidebar's own /kit guard.
//
// This is a REAL route inside the REAL (app) shell, not an HTML prototype: the
// composition question this board settles ("is the lesson list primary, or does
// a hero banner lead?") is only answerable at the page's real width, against the
// real sidebar, with the real fonts. It renders at max-w-4xl — the SHIPPED
// course-home width, NOT the dashboard's max-w-6xl. Whether to widen toward
// DESIGN.md's 1120px is a finding this board is meant to surface, not a
// pre-decision baked into its chrome.
//
// Staff-only: the (app) layout already gates on a session, and this adds the
// staff check. A student who guesses the URL lands on the dashboard.

export const metadata: Metadata = {
  title: "Course home — variant board",
};

const NOW = new Date("2026-07-15T12:00:00+07:00");

function BoardSection({
  title,
  caption,
  children,
}: {
  title: string;
  caption: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <SectionHeading>{title}</SectionHeading>
        <p className="text-sm text-muted-foreground">{caption}</p>
      </div>
      {children}
    </section>
  );
}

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

function PendingVariants({ label }: { label: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border px-4 py-6">
      <p className="text-sm text-muted-foreground">ยังไม่มีตัวเลือกของ {label}</p>
    </div>
  );
}

export default async function CourseHomeKitBoardPage({
  searchParams,
}: PageProps<"/kit/course">) {
  const { user } = await requireSession();
  if (!(await resolveIsStaff(user.id))) redirect("/");

  const { fixture } = await searchParams;
  const selectedId = typeof fixture === "string" ? fixture : courseHomeFixtures[0].id;
  const selected =
    courseHomeFixtures.find((entry) => entry.id === selectedId) ?? courseHomeFixtures[0];

  // One derive, one clock, shared by every variant on the board: two variants
  // side by side must never disagree about the numbers they are arguing over.
  const view = deriveCourseHomeView(selected.input, NOW);

  // Composed preview picks. Header and outline are now LOCKED and promoted to
  // features/course-site (icon rows + card-per-chapter), so each board holds a
  // single entry (id v1) and this just points the composed preview at it.
  // Budget is still UNDECIDED — three languages remain on the board — so its
  // pick (v2, the remaining-time-led statement) is a front-runner, not a lock.
  const CURRENT_PICKS = { header: "v1", outline: "v1", budget: "v2" } as const;

  const pickedHeader = courseHeaderVariants.find((v) => v.id === CURRENT_PICKS.header);
  const pickedOutline = courseOutlineVariants.find((v) => v.id === CURRENT_PICKS.outline);

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-16 px-4 py-12 pb-24 sm:px-6">
      <header className="space-y-3">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          ผังตัวเลือก — หน้าคอร์ส
        </h1>
        <p className="text-sm text-muted-foreground">
          เปรียบเทียบตัวเลือกของแต่ละคอมโพเนนต์ที่ความกว้างจริงของหน้าคอร์ส (max-w-4xl)
          บนโครงจริงของแอป — เพื่อเลือกผู้ชนะ ไม่ใช่หน้าจำลอง
        </p>

        {/* Fixture toggle — every variant must survive BOTH data shapes. */}
        <div className="flex flex-wrap gap-2 pt-1">
          {courseHomeFixtures.map((entry) => {
            const active = entry.id === selected.id;
            return (
              <a
                key={entry.id}
                href={`?fixture=${entry.id}`}
                aria-current={active ? "true" : undefined}
                className={
                  active
                    ? "rounded-lg border border-border bg-primary px-3 py-1.5 text-sm text-primary-foreground"
                    : "rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
                }
              >
                {entry.label}
              </a>
            );
          })}
        </div>
      </header>

      <BoardSection
        title="ส่วนหัวคอร์ส (CourseHeader)"
        caption="แกนที่ต้องตัดสิน: ภาพแบนเนอร์ควรนำหน้า ลดบทบาท หรือตัดทิ้ง"
      >
        {courseHeaderVariants.length === 0 ? (
          <PendingVariants label="ส่วนหัวคอร์ส" />
        ) : (
          <div className="space-y-6">
            {courseHeaderVariants.map(({ id, name, blurb, Component }) => (
              <VariantFrame key={id} id={id} name={name} blurb={blurb}>
                <Component header={view.header} budget={view.budget} />
              </VariantFrame>
            ))}
          </div>
        )}
      </BoardSection>

      <BoardSection
        title="งบเวลาดู (WatchBudget)"
        caption="แกนที่ต้องตัดสิน: บอกเวลาที่เหลืออย่างไรให้เป็นขอบเขตปกติ ไม่ใช่คำเตือน"
      >
        {view.budget === null ? (
          <p className="text-sm text-muted-foreground">
            ตัวอย่างนี้เรียนได้ไม่จำกัด — งบเวลาดูถูกซ่อนทั้งบล็อก สลับไปตัวอย่าง “มีเวลาจำกัด” เพื่อดู
          </p>
        ) : watchBudgetVariants.length === 0 ? (
          <PendingVariants label="งบเวลาดู" />
        ) : (
          <div className="space-y-6">
            {watchBudgetVariants.map(({ id, name, blurb, Component }) => (
              <VariantFrame key={id} id={id} name={name} blurb={blurb}>
                <Component budget={view.budget!} />
              </VariantFrame>
            ))}
          </div>
        )}
      </BoardSection>

      <BoardSection
        title="สารบัญบทเรียน (CourseOutline)"
        caption="แกนที่ต้องตัดสิน: แสดงความคืบหน้ารายบทเรียนและจุดที่ค้างไว้อย่างไร"
      >
        {courseOutlineVariants.length === 0 ? (
          <PendingVariants label="สารบัญบทเรียน" />
        ) : (
          <div className="space-y-6">
            {courseOutlineVariants.map(({ id, name, blurb, Component }) => (
              <VariantFrame key={id} id={id} name={name} blurb={blurb}>
                <Component chapters={view.chapters} />
              </VariantFrame>
            ))}
          </div>
        )}
      </BoardSection>

      <BoardSection
        title="ประกอบร่าง (ตัวเลือกปัจจุบัน)"
        caption="ตัวเลือกที่เล็งไว้ ประกอบเป็นหน้าเดียว — ตัดสินลำดับความสำคัญของทั้งหน้า ไม่ใช่ทีละชิ้น"
      >
        {pickedHeader && pickedOutline ? (
          <div className="space-y-10 rounded-lg border border-border p-4">
            <pickedHeader.Component header={view.header} budget={view.budget} />
            <pickedOutline.Component chapters={view.chapters} />
          </div>
        ) : (
          <PendingVariants label="ภาพรวมหน้า" />
        )}
      </BoardSection>
    </main>
  );
}
