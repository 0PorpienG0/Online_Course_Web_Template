import { Loader2 } from "lucide-react";

import { SiteFooter } from "@/features/marketing/site-footer";
import { SiteNav } from "@/features/marketing/site-nav";

// Suspense fallback for the public course detail page. The page is an async
// server component that blocks on a Prisma query, so without this the router
// would freeze on the previous page until the DB round-trip resolved. We keep
// the real chrome (nav + footer) and just spin in the content area — same frame
// as page.tsx, so the swap is seamless.
export default function CourseDetailLoading() {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <SiteNav />
      <main className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <Loader2
          className="size-10 animate-spin text-muted-foreground"
          aria-hidden
        />
        <span className="sr-only">Loading course…</span>
      </main>
      <SiteFooter />
    </div>
  );
}
