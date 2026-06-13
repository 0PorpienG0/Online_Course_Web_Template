import Link from "next/link";

import { NavAuth } from "./nav-auth";

// Top navigation for the course site. Brand on the left, the catalog + an
// auth-aware CTA on the right (NavAuth: "Sign in" when logged out, an avatar
// menu when logged in). Rebranded in place on the course-site branch (LE-5):
// the dead #features/#pricing marketing anchors are gone — every link now goes
// somewhere real (/courses, /login).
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
          Demo Academy
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/courses"
            className="px-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            Courses
          </Link>
          <NavAuth />
        </div>
      </nav>
    </header>
  );
}
