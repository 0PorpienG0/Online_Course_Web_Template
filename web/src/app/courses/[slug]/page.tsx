import Link from "next/link";
import { notFound } from "next/navigation";

import { courseImageStyle, formatTHB } from "@/features/course-site/course-visuals";
import { buttonVariants } from "@/shared/ui/button";
import { SiteFooter } from "@/features/marketing/site-footer";
import { SiteNav } from "@/features/marketing/site-nav";
import { cn } from "@/shared/utils/cn";
import { prisma } from "@/shared/db/client";

// Lane E — public course detail. Title, description, and the flat lesson list
// (ContentNode children of type "lesson"). Each lesson's "Start watching" links
// to the gated /watch/[lessonId] route, which decides access. A slug with no
// matching course 404s.
export default async function CourseDetailPage({
  params,
}: PageProps<"/courses/[slug]">) {
  const { slug } = await params;
  const course = await prisma.course.findUnique({
    where: { slug },
    select: {
      title: true,
      description: true,
      slug: true,
      thumbnailUrl: true,
      priceTHB: true,
      contentNodes: {
        where: { type: "lesson" },
        orderBy: { order: "asc" },
        select: { id: true, title: true },
      },
    },
  });

  if (!course) notFound();

  const price = formatTHB(course.priceTHB);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <SiteNav />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
        <Link
          href="/courses"
          className="text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          ← All courses
        </Link>

        <div
          className="mt-4 flex aspect-[3/1] items-center justify-center rounded-xl border border-border"
          style={courseImageStyle(course.slug, course.thumbnailUrl)}
        >
          {!course.thumbnailUrl && (
            <span aria-hidden className="text-5xl font-bold text-white/90 drop-shadow-sm">
              {course.title.charAt(0)}
            </span>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{course.title}</h1>
          {price && (
            <span className="rounded-md border border-border px-3 py-1 text-sm font-medium">
              {price}
            </span>
          )}
        </div>
        {course.description && (
          <p className="mt-3 max-w-2xl text-muted-foreground">{course.description}</p>
        )}

        <section className="mt-10">
          <h2 className="mb-4 text-lg font-semibold tracking-tight">
            Lessons{" "}
            <span className="text-sm font-normal text-muted-foreground">
              ({course.contentNodes.length})
            </span>
          </h2>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {course.contentNodes.map((lesson, i) => (
              <li
                key={lesson.id}
                className="flex items-center justify-between gap-4 p-4"
              >
                <div className="flex items-center gap-3">
                  <span className="inline-flex size-7 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                    {i + 1}
                  </span>
                  <span className="text-sm">{lesson.title}</span>
                </div>
                <Link
                  href={`/watch/${lesson.id}`}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                >
                  Start watching
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
