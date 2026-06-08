import Link from "next/link";

import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// Top navigation for the marketing page. Brand on the left, a single login CTA on
// the right. The /login route is owned by Lane B (features/auth); linking to it
// here is the intended cross-lane seam.
export function SiteNav() {
  return (
    <header className="sticky top-0 z-20 w-full border-b border-border/60 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <nav className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 text-sm font-semibold tracking-tight"
        >
          <span
            aria-hidden
            className="inline-flex size-6 items-center justify-center rounded-md bg-primary text-[0.7rem] font-bold text-primary-foreground"
          >
            ◆
          </span>
          Coursemark
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="#features"
            className="hidden px-2 text-sm text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
          >
            Features
          </Link>
          <Link
            href="#pricing"
            className="hidden px-2 text-sm text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
          >
            Pricing
          </Link>
          <Link
            href="/login"
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
          >
            Sign in
          </Link>
          <Link
            href="/login"
            className={cn(buttonVariants({ size: "sm" }))}
          >
            Get started
          </Link>
        </div>
      </nav>
    </header>
  );
}
