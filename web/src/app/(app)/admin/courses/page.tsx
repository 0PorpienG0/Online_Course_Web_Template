import Link from "next/link";

import { getViewerRole } from "@/features/admin/viewer-role.server";
import { courseStore } from "@/features/admin/stores";
import { requireSession } from "@/features/auth/session-guard.server";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// T3 — admin courses list. The /admin layout already bounces non-staff; the
// per-mutation gate inside createCourseAction/updateCourseAction is the real
// boundary — this page is read-only. Scope mirrors listEnrollableCourses's
// role -> scope mapping: admin sees every course, teacher sees only the
// courses they own.
export default async function AdminCoursesPage() {
  const { user } = await requireSession();
  const role = await getViewerRole(user.id);

  const courses =
    role === "admin"
      ? await courseStore.listForSelect()
      : await courseStore.listOwnedBy(user.id);

  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight">Courses</h1>
          <p className="text-muted-foreground">
            Create and manage courses — metadata, access policy, and content.
          </p>
        </div>
        <Link href="/admin/courses/new" className={cn(buttonVariants({ variant: "default" }))}>
          New course
        </Link>
      </div>

      {courses.length === 0 ? (
        <div className="mx-auto max-w-md rounded-xl border border-border bg-background p-8 text-center shadow-sm">
          <p className="text-sm text-muted-foreground">
            No courses yet. Create your first course to get started.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {courses.map((c) => (
            <li key={c.id}>
              <Link
                href={`/admin/courses/${c.id}`}
                className="block truncate px-4 py-3 text-sm transition-colors hover:bg-muted"
              >
                {c.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
