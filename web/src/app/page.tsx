import Link from "next/link";

import { CourseCard } from "@/features/course-site/course-card";
import { LandingHero } from "@/features/course-site/landing-hero";
import { SiteFooter } from "@/features/marketing/site-footer";
import { SiteNav } from "@/features/marketing/site-nav";
import { prisma } from "@/shared/db/client";

// Lane E — course-site landing. Hero + a few featured courses pulled from the DB.
// Routing stays thin; the sections live in features/course-site. Catalog + detail
// are public; the watch route behind the cards is gated.
export default async function Home() {
  const courses = await prisma.course.findMany({
    orderBy: { createdAt: "asc" },
    take: 3,
    select: {
      slug: true,
      title: true,
      description: true,
      thumbnailUrl: true,
      priceTHB: true,
    },
  });

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <SiteNav />
      <main className="flex-1">
        <LandingHero />
        <section className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
          <div className="mb-6 flex items-end justify-between">
            <h2 className="text-2xl font-semibold tracking-tight">
              Featured courses
            </h2>
            <Link
              href="/courses"
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              View all →
            </Link>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <CourseCard key={course.slug} course={course} />
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
