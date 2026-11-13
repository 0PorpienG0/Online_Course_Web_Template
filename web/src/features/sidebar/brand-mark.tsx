import Link from "next/link";

import { cn } from "@/shared/utils/cn";
import { APP_SHORT_NAME } from "./nav-items";

// The shell's brand: a brand-blue tile with the app initial, plus the short
// name. Links home. Used by the desktop sidebar and the phone top bar.
export function BrandMark({
  showName = true,
  className,
}: {
  showName?: boolean;
  className?: string;
}) {
  return (
    <Link
      href="/"
      aria-label={showName ? undefined : APP_SHORT_NAME}
      className={cn(
        "flex items-center gap-2.5 rounded-lg text-[15px] font-semibold text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-7 flex-none place-items-center rounded-lg bg-primary text-sm font-bold text-primary-foreground"
      >
        {APP_SHORT_NAME.charAt(0)}
      </span>
      {showName && <span>{APP_SHORT_NAME}</span>}
    </Link>
  );
}
