import Link from "next/link";

import { CourseCard } from "@/features/course-site/course-card";
import { prisma } from "@/shared/db/client";

// Lane E — course-site landing. Marketing chrome (hero/nav/footer) removed;
// this becomes a dashboard in a later task. For now: a few featured courses
// pulled from the DB.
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
    <main className="flex-1">
      <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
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
  );
}
