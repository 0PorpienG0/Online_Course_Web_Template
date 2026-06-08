import Link from "next/link";

import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

// Simple pricing-as-CTA band (build spec E1 allows pricing OR a CTA). One honest
// card during the pilot phase — no plan matrix, no variant harness (Phase 7).
const included = [
  "Watermarked, traceable video player",
  "Single-device session enforcement",
  "Resume + adjustable playback speed",
  "Watch-time limits per enrollment",
];

export function PricingCta() {
  return (
    <section id="pricing" className="scroll-mt-16 border-t border-border/60 bg-muted/30">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
        <div className="mx-auto max-w-xl">
          <div className="flex flex-col items-center gap-6 rounded-2xl border border-border bg-card p-8 text-center text-card-foreground shadow-sm sm:p-10">
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                Pilot plan
              </span>
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Launch one protected course
              </h2>
              <p className="text-muted-foreground text-pretty">
                Everything you need to sell and protect a course. Talk to us to get set
                up — we onboard each teacher by hand during the pilot.
              </p>
            </div>

            <ul className="grid w-full gap-2 text-left text-sm">
              {included.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span aria-hidden className="mt-0.5 text-primary">
                    ✓
                  </span>
                  <span className="text-muted-foreground">{item}</span>
                </li>
              ))}
            </ul>

            <Link
              href="/login"
              className={cn(buttonVariants({ size: "lg" }), "w-full px-5 sm:w-auto")}
            >
              Get started
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
