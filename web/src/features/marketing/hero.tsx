import Link from "next/link";

import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// Hero: the pitch in one screen. Headline leads with the wedge — every frame is
// traceable to the viewer — and the CTA routes to login. The mock on the right is
// a static stand-in for the real watermarked player (Lane D / integration) so the
// page reads finished without depending on the player build.
export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,color-mix(in_oklch,var(--primary),transparent_92%),transparent)]"
      />
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
        <div className="flex flex-col items-start gap-6 text-left">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground">
            <span className="size-1.5 rounded-full bg-primary" />
            Built so courses can&apos;t be quietly reshared
          </span>
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Sell your course. Keep it yours.
          </h1>
          <p className="max-w-md text-base text-muted-foreground text-pretty sm:text-lg">
            Coursemark stamps every frame with the viewer&apos;s name, email, and ID —
            visibly and unremovably. If a leak ever surfaces, it points back to one
            account.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href="/login"
              className={cn(buttonVariants({ size: "lg" }), "px-5")}
            >
              Get started
            </Link>
            <Link
              href="#features"
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "px-5"
              )}
            >
              See how it works
            </Link>
          </div>
          <p className="text-xs text-muted-foreground">
            One device per account · resume where you left off · no extra plugins.
          </p>
        </div>

        <HeroPlayerMock />
      </div>
    </section>
  );
}

// Static visual of the protected player: a video surface with a drifting watermark
// chip. Decorative only — the production overlay is session-seeded server-side.
function HeroPlayerMock() {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <div className="aspect-video w-full overflow-hidden rounded-xl border border-border bg-gradient-to-br from-muted to-background shadow-sm">
        <div className="relative size-full">
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="inline-flex size-14 items-center justify-center rounded-full bg-background/80 text-foreground shadow-sm">
              <span aria-hidden className="ml-1 text-lg">
                ▶
              </span>
            </span>
          </div>
          {/* Drifting identity watermark — the product, made visible. */}
          <div className="absolute right-3 top-3 rounded-md bg-background/70 px-2 py-1 text-[0.65rem] leading-tight text-muted-foreground backdrop-blur">
            Napat S. · napat@email.com
            <br />
            ID ••• ••• 2317
          </div>
          <div className="absolute bottom-4 left-4 rotate-[-4deg] rounded-md bg-background/40 px-2 py-1 text-[0.6rem] text-muted-foreground/80 backdrop-blur">
            napat@email.com
          </div>
          <div className="absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-background/70 to-transparent" />
          <div className="absolute inset-x-3 bottom-2 flex items-center gap-2">
            <div className="h-1 flex-1 rounded-full bg-foreground/15">
              <div className="h-full w-1/3 rounded-full bg-primary" />
            </div>
            <span className="text-[0.6rem] text-muted-foreground">1.0×</span>
          </div>
        </div>
      </div>
    </div>
  );
}
