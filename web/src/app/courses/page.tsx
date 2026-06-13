import type { Metadata } from "next";

import { CourseCard } from "@/features/course-site/course-card";
import { SiteFooter } from "@/features/marketing/site-footer";
import { SiteNav } from "@/features/marketing/site-nav";
import { prisma } from "@/shared/db/client";

export const metadata: Metadata = {
  title: "Courses — Demo Academy",
};

// Lane E — public course catalog. A card grid read straight from the Course
// rows. No search/categories (deferred); the grid is the whole page.
export default async function CoursesPage() {
  const courses = await prisma.course.findMany({
    orderBy: { createdAt: "asc" },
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
        <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
          <div className="mb-8 space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight">Courses</h1>
            <p className="text-muted-foreground">
              Browse the catalog and start watching.
            </p>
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
