import Link from "next/link";

import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// Plain course-site landing hero (Lane E reframe): a headline + a single "Browse
// courses" CTA. Deliberately NO watermark/pitch copy, pricing, or FAQ — that
// SaaS-style pitch lives on the preserved marketing page. The "aha" moves into
// the player, where the viewer watches their own name drift across the frame.
export function LandingHero() {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,color-mix(in_oklch,var(--primary),transparent_92%),transparent)]"
      />
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6 px-4 py-20 text-center sm:px-6 lg:py-28">
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground">
          <span className="size-1.5 rounded-full bg-primary" />
          Learn at your own pace
        </span>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Courses that take you from curious to capable.
        </h1>
        <p className="max-w-xl text-base text-muted-foreground text-pretty sm:text-lg">
          Practical, project-led video courses you can watch anywhere — and pick
          up right where you left off.
        </p>
        <Link
          href="/courses"
          className={cn(buttonVariants({ size: "lg" }), "px-6")}
        >
          Browse courses
        </Link>
      </div>
    </section>
  );
}
