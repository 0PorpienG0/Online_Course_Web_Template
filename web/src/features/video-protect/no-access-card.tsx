import Link from "next/link";

import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";
import type { EnrollmentRefuseReason } from "@/shared/auth/enrollment-guard";

// T9 / C2 — shared "No access yet" card. Extracted from the identical inline
// JSX + message map that used to live separately in both
// watch/[lessonId]/page.tsx and courses/[slug]/page.tsx. Callers own the back
// link's href/label since that's the only thing that differs between them.

export type NoAccessReason = EnrollmentRefuseReason;

export const NO_ACCESS_MESSAGE: Record<NoAccessReason, string> = {
  none: "You don't have access to this course yet.",
  expired: "Your access to this course has expired.",
  capped: "You've used up your watch time for this course.",
};

export const NO_ACCESS_GUIDANCE: Record<NoAccessReason, string> = {
  none: "Ask your tutor to enroll you.",
  expired: "Contact your tutor to renew your access.",
  capped: "Contact your tutor to renew your access.",
};

export function NoAccessCard({
  reason,
  backHref,
  backLabel,
}: {
  reason: NoAccessReason;
  backHref: string;
  backLabel: string;
}) {
  return (
    <div className="mx-auto max-w-md rounded-xl border border-border bg-background p-8 text-center shadow-sm">
      <h1 className="text-xl font-semibold tracking-tight">No access yet</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {NO_ACCESS_MESSAGE[reason]}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{NO_ACCESS_GUIDANCE[reason]}</p>
      <Link
        href={backHref}
        className={cn(buttonVariants({ variant: "outline" }), "mt-6")}
      >
        {backLabel}
      </Link>
    </div>
  );
}
