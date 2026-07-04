import { Loader2 } from "lucide-react";

// Suspense fallback for the watch page. The page is an async server
// component that blocks on Prisma queries, so without this the router would
// freeze on the previous page until they resolved. Just spin in the content
// area — same frame as page.tsx, so the swap is seamless.
export default function CourseDetailLoading() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center px-4 py-12 sm:px-6">
      <Loader2
        className="size-10 animate-spin text-muted-foreground"
        aria-hidden
      />
      <span className="sr-only">Loading course…</span>
    </main>
  );
}
