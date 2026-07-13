import Link from "next/link";

import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// T5 — zero-enrollment dashboard state. The app is closed: there is no
// browse/marketing link, since access is assigned by an administrator, not
// self-serve. Staff (admin/teacher, per resolveAdminAccess) get an extra
// shortcut into /admin so they aren't stranded on an otherwise dead-end page.
export function DashboardEmptyState({ isStaff }: { isStaff: boolean }) {
  return (
    <div className="mx-auto max-w-md rounded-xl border border-border bg-background p-8 text-center shadow-sm">
      <h1 className="text-xl font-semibold tracking-tight">No courses yet</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {isStaff ? (
          <>You&apos;re not enrolled in any courses yet. Manage all courses in the admin area.</>
        ) : (
          <>
            Access to courses is assigned by an administrator. Contact your
            instructor to get enrolled.
          </>
        )}
      </p>
      {isStaff && (
        <Link href="/admin" className={cn(buttonVariants({ variant: "outline" }), "mt-6")}>
          Go to admin
        </Link>
      )}
    </div>
  );
}
