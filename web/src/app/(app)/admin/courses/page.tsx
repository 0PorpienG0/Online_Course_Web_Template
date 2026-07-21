import Link from "next/link";
import { BookPlus } from "lucide-react";

import { deriveAdminCourseListItem } from "@/features/admin/admin-course-list-core";
import { getViewerRole } from "@/features/admin/viewer-role.server";
import { courseStore } from "@/features/admin/stores";
import { requireSession } from "@/features/auth/session-guard.server";
import { AdminCourseListFilters } from "@/features/admin/ui/course-list-filters";
import { buttonVariants } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageTitle } from "@/shared/ui/page-title";
import { cn } from "@/shared/utils/cn";

// T3 — admin courses list. The /admin layout already bounces non-staff; the
// per-mutation gate inside createCourseAction/updateCourseAction is the real
// boundary — this page is read-only. Scope mirrors listEnrollableCourses's
// role -> scope mapping: admin sees every course, teacher sees only the
// courses they own.
//
// Redesign (decisions 3a/4a/7a): a WIDE workbench (breaks the /admin max-w-2xl
// form column), a rich list (thumbnail + published/draft + lesson & enrollment
// counts + owning teacher for admins), and full Thai copy. The list-rows
// presentation is the locked `AdminCourseList`; `/admin/courses/new` rides the
// Forms conventions unchanged (folded in as the header CTA).
export default async function AdminCoursesPage() {
  const { user } = await requireSession();
  const role = await getViewerRole(user.id);
  const isAdmin = role === "admin";

  const rows = isAdmin
    ? await courseStore.listForAdminList()
    : await courseStore.listOwnedForAdminList(user.id);
  const items = rows.map(deriveAdminCourseListItem);

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <PageTitle>คอร์สทั้งหมด</PageTitle>
          <p className="text-muted-foreground">
            สร้างและจัดการคอร์ส — ข้อมูล นโยบายการเข้าถึง และเนื้อหา
          </p>
        </div>
        <Link
          href="/admin/courses/new"
          className={cn(buttonVariants({ variant: "default" }))}
        >
          สร้างคอร์สใหม่
        </Link>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={BookPlus}
          title="ยังไม่มีคอร์ส"
          description="สร้างคอร์สแรกของคุณเพื่อเริ่มต้น"
          action={
            <Link
              href="/admin/courses/new"
              className={cn(buttonVariants({ variant: "default" }))}
            >
              สร้างคอร์สใหม่
            </Link>
          }
        />
      ) : (
        <AdminCourseListFilters items={items} showTeacher={isAdmin} />
      )}
    </section>
  );
}
