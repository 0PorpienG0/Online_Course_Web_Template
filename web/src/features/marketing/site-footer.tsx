import Link from "next/link";

// Minimal footer for the course site. Brand, a one-line positioning, and real
// links (Courses, Sign in). Rebranded in place on the course-site branch (LE-5);
// the dead #features/#pricing anchors are gone.
export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-border/60">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
          <span
            aria-hidden
            className="inline-flex size-6 items-center justify-center rounded-md bg-primary text-[0.7rem] font-bold text-primary-foreground"
          >
            ◆
          </span>
          Demo Academy
        </div>
        <p className="text-xs text-muted-foreground">
          On-demand courses from people who do the work.
        </p>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <Link href="/courses" className="transition-colors hover:text-foreground">
            Courses
          </Link>
          <Link href="/login" className="transition-colors hover:text-foreground">
            Sign in
          </Link>
        </div>
      </div>
      <div className="border-t border-border/60">
        <div className="mx-auto w-full max-w-6xl px-4 py-4 text-center text-xs text-muted-foreground sm:px-6">
          © {year} Demo Academy. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
