import { Faq } from "@/features/marketing/faq";
import { FeatureGrid } from "@/features/marketing/feature-grid";
import { Hero } from "@/features/marketing/hero";
import { PricingCta } from "@/features/marketing/pricing-cta";
import { SiteFooter } from "@/features/marketing/site-footer";
import { SiteNav } from "@/features/marketing/site-nav";

// Lane E — marketing landing page. Routing stays thin here; each section lives in
// features/marketing. The nav/CTAs link to /login (Lane B, features/auth).
export default function Home() {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <SiteNav />
      <main className="flex-1">
        <Hero />
        <FeatureGrid />
        <PricingCta />
        <Faq />
      </main>
      <SiteFooter />
    </div>
  );
}
