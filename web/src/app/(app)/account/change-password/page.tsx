import type { Metadata } from "next";
import Link from "next/link";

import { requireSession } from "@/features/auth/session-guard.server";
import { ChangePasswordForm } from "@/features/auth/change-password-form";
import { PageTitle } from "@/shared/ui/page-title";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// Change-password lives on its own page under /account (linked from the
// profile view), not inline on /account. Anyone signed in may change their
// own password — no role required; the (app) layout already gates this
// route, and this defensive guard mirrors the group idiom.
//
// CHROME ONLY (account redesign, Q5): this page's shell — title, Thai copy,
// back-link — is brought in line with the redesigned /account it hangs off,
// so the two don't read as different products across one click. The FORM
// itself (ChangePasswordForm) is deliberately untouched and belongs to the
// Forms phase; do not restyle its internals here.
export const metadata: Metadata = {
  title: "เปลี่ยนรหัสผ่าน",
};

export default async function ChangePasswordPage() {
  await requireSession();

  return (
    <main className="mx-auto w-full max-w-md px-4 py-12 sm:px-6">
      <div className="mb-8 space-y-1">
        <Link
          href="/account"
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "-ml-2 mb-2",
          )}
        >
          ← บัญชีผู้ใช้
        </Link>
        <PageTitle>เปลี่ยนรหัสผ่าน</PageTitle>
        <p className="text-muted-foreground">
          ตั้งรหัสผ่านใหม่สำหรับเข้าสู่ระบบ
        </p>
      </div>

      <ChangePasswordForm />
    </main>
  );
}
