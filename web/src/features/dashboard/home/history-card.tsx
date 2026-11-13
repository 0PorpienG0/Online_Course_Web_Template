import Link from "next/link";
import { CheckIcon, PlayIcon } from "@/shared/ui/n00-icons";

import { cn } from "@/shared/utils/cn";
import { formatClock, formatWatchedAt, type HomeHistoryItem } from "../home-model";
import { courseImageStyle } from "@/features/course-site/course-visuals";
import { courseArt } from "./course-art";

// One lesson in "Watch history": a 16:9 thumb (the course's subject gradient
// with its subject name, or the real thumbnail) with a play
// or check badge, the watched/length badge and a resume bar, then the lesson
// title and when it was watched. The whole card resumes the lesson.
export function HistoryCard({ item, now, delay }: { item: HomeHistoryItem; now: Date; delay: number }) {
  const done = item.completed;
  const pct =
    done ? 100 : item.durationSeconds ? Math.min(100, (item.positionSeconds / item.durationSeconds) * 100) : 0;
  const art = courseArt(item.courseSlug, item.courseTitle);
  const image = courseImageStyle(item.courseSlug, item.thumbnailUrl);
  const hasImage = "backgroundImage" in image;
  return (
    <Link
      href={`/watch/${item.lessonId}`}
      className="group/hist reveal-item grid snap-start content-start gap-2 rounded-[14px] outline-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      style={{ "--d": delay } as React.CSSProperties}
    >
      <div
        className="relative aspect-video overflow-hidden rounded-[14px] bg-[radial-gradient(80%_90%_at_85%_100%,color-mix(in_srgb,var(--g2)_65%,white),transparent_60%),linear-gradient(135deg,var(--g1),var(--g2))] text-white transition-[scale] duration-300 group-active/hist:scale-[0.97]"
        style={{ "--g1": art.from, "--g2": art.to, ...image } as React.CSSProperties}
      >
        {!hasImage && (
          <span className="absolute top-2 left-2.5 text-xs font-semibold opacity-90">{art.subject}</span>
        )}
        <span
          aria-hidden="true"
          className="absolute inset-0 m-auto grid size-10 place-items-center rounded-full bg-white/[0.22] text-white backdrop-blur-[6px] transition-[scale,background-color] duration-300 ease-spring group-hover/hist:scale-[1.12] group-hover/hist:bg-white/[0.34] [&_svg]:size-4"
        >
          {done ? <CheckIcon /> : <PlayIcon className="ml-0.5 fill-current" />}
        </span>
        <span className="absolute right-2 bottom-3 rounded-md bg-black/45 px-1.5 py-px text-[11.5px] leading-normal text-white tabular-nums">
          {done
            ? "Watched"
            : item.durationSeconds
              ? `${formatClock(item.positionSeconds)} / ${formatClock(item.durationSeconds)}`
              : formatClock(item.positionSeconds)}
        </span>
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-white/30">
          <span className={cn("reveal-bar block h-full bg-white")} style={{ width: `${pct}%` }} />
        </span>
      </div>
      <b className="line-clamp-2 text-sm leading-[1.45] font-medium text-foreground">{item.title}</b>
      <small className="-mt-1 truncate text-[12.5px] text-muted-foreground tabular-nums">
        Lesson {item.lessonNumber} · {formatWatchedAt(item.watchedAt, now)}
      </small>
    </Link>
  );
}
