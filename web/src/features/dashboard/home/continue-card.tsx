import Link from "next/link";
import { PlayIcon } from "@/shared/ui/n00-icons";

import { cn } from "@/shared/utils/cn";
import { formatClock, type HomeContinue } from "../home-model";
import { courseKicker } from "./course-art";
import { CourseCover } from "./course-cover";
import { CARD_SHELL, CTA_PILL, STRETCHED_LINK } from "./home-course-card";
import { ProgressLine } from "./progress-line";

// The big Continue card (N00 bento, left column). Same two-target rule as the
// course cards, plus the cover: the cover (with its play button) and the
// Continue pill go to the lesson player; the rest of the card opens the
// course page.
export function ContinueCard({ data }: { data: HomeContinue }) {
  const { course, lesson } = data;
  const lessonPct =
    lesson.durationSeconds && lesson.durationSeconds > 0
      ? Math.min(100, (lesson.positionSeconds / lesson.durationSeconds) * 100)
      : 0;
  const watchHref = `/watch/${lesson.id}`;

  return (
    <article
      className={cn(
        CARD_SHELL,
        "reveal-item md:col-start-1 md:row-span-2 md:row-start-1 md:grid-rows-[minmax(0,1fr)_auto]",
      )}
      style={{ "--d": 1 } as React.CSSProperties}
    >
      <div className="relative min-h-0 overflow-hidden">
        <CourseCover
          slug={course.slug}
          title={course.title}
          thumbnailUrl={course.thumbnailUrl}
          className="home-cover-zoom aspect-video md:aspect-auto md:h-full md:min-h-60"
        />
        <Link
          href={watchHref}
          aria-label={`${data.label} ${lesson.title}`}
          className="group/cover absolute inset-0 z-20 outline-none focus-visible:shadow-[inset_0_0_0_3px_white,inset_0_0_0_5px_var(--brand)]"
        >
          <span
            aria-hidden="true"
            className="reveal-pop absolute inset-0 m-auto grid size-16 place-items-center rounded-full bg-white/25 text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.35),0_10px_30px_-10px_rgb(0_0_0/0.4)] backdrop-blur-[10px] backdrop-saturate-[1.4] transition-[scale,background-color] duration-[250ms] ease-spring group-hover/card:scale-[1.08] group-hover/card:bg-white/[0.34] group-hover/cover:scale-[1.12] group-active/card:scale-[0.94]"
          >
            <PlayIcon className="ml-[3px] size-6 fill-current" />
          </span>
          {lesson.durationSeconds !== null && (
            <span className="absolute right-3 bottom-3.5 rounded-lg bg-black/50 px-2 py-0.5 text-xs leading-normal text-white tabular-nums">
              {formatClock(lesson.positionSeconds)} / {formatClock(lesson.durationSeconds)}
            </span>
          )}
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[5px] bg-white/30">
            <span className="reveal-bar block h-full bg-white" style={{ width: `${lessonPct}%` }} />
          </span>
        </Link>
      </div>
      <div className="flex min-w-0 flex-col gap-2 px-5 pt-[18px] pb-5">
        <p className="text-[12.5px] font-medium text-muted-foreground tabular-nums">
          {courseKicker(course.slug, course.title)} · Chapter {lesson.chapterNumber} · Lesson {lesson.lessonNumber} of{" "}
          {data.total}
        </p>
        <h2 className="line-clamp-2 text-[21px] leading-[1.35] font-semibold tracking-[-0.01em] text-foreground md:text-2xl">
          <Link href={`/courses/${course.slug}`} className={STRETCHED_LINK}>
            {lesson.title}
          </Link>
        </h2>
        <p className="text-[13.5px] text-muted-foreground tabular-nums">
          {course.title}
          {data.minutesLeft !== null && ` · ${data.minutesLeft} min left`}
        </p>
        <ProgressLine pct={data.pct} label={`${course.title} progress`} />
        <div className="mt-auto flex items-center justify-between gap-2.5 pt-1.5 text-[12.5px]">
          <span className="text-muted-foreground tabular-nums">
            {data.completedCount} of {data.total} lessons
          </span>
          <Link href={watchHref} className={cn(CTA_PILL, "bg-primary text-primary-foreground")}>
            <PlayIcon aria-hidden="true" className="fill-current" />
            {data.label}
          </Link>
        </div>
      </div>
    </article>
  );
}
