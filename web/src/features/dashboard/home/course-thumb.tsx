import { cn } from "@/shared/utils/cn";
import { courseArt } from "./course-art";

// N00's small course tile (`th9`): the course's subject gradient with a two-
// letter mark (คณ, ฟส, EN…). Used in the search palette and notifications.

export function thumbLetters(subject: string): string {
  const thai = subject.match(/[ก-ฮ]/g);
  if (thai && thai.length > 0) return thai.slice(0, 2).join("");
  const latin = subject.match(/[A-Za-z0-9]/g);
  return latin ? latin.slice(0, 2).join("").toUpperCase() : subject.slice(0, 2);
}

export function CourseThumb({
  slug,
  title,
  expired = false,
  className,
}: {
  slug: string;
  title: string;
  expired?: boolean;
  className?: string;
}) {
  const art = courseArt(slug, title);
  return (
    <i
      aria-hidden="true"
      className={cn(
        "grid size-8 flex-none place-items-center rounded-[9px] font-display text-[11px] font-bold tracking-[0.02em] text-white not-italic shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)]",
        expired && "opacity-55 grayscale",
        className,
      )}
      style={{ background: `linear-gradient(135deg, ${art.from}, ${art.to})` }}
    >
      {thumbLetters(art.subject)}
    </i>
  );
}
