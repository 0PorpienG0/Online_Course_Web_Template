import { courseImageStyle } from "@/features/course-site/course-visuals";
import { cn } from "@/shared/utils/cn";
import { SAMPLE_TUTOR, courseArt, type ArtTheme } from "./course-art";

// A course's cover art: the real thumbnail when there is one, otherwise the
// N00 placeholder poster (subject colour, level chip, name, subtitle, a
// subject motif, a teacher silhouette and the tutor badge). Text sizes are in
// container units, so the same poster reads at hero, card and history sizes.

function Motif({ theme }: { theme: ArtTheme }) {
  const common = {
    className: "absolute inset-0 size-full",
    viewBox: "0 0 320 180",
    preserveAspectRatio: "xMidYMid slice",
    "aria-hidden": true,
  } as const;
  switch (theme) {
    case "math":
      return (
        <svg {...common}>
          <path
            d="M0 30H320M0 60H320M0 90H320M0 120H320M0 150H320M40 0V180M80 0V180M120 0V180M160 0V180M200 0V180M240 0V180M280 0V180"
            stroke="#fff"
            strokeOpacity=".07"
          />
          <path d="M150 20 Q 215 230 290 20" fill="none" stroke="var(--ac)" strokeWidth="4" strokeLinecap="round" opacity=".9" />
          <text x="18" y="168" fontSize="40" fill="#fff" opacity=".12" fontFamily="Georgia, serif">
            x² √ π ∑
          </text>
        </svg>
      );
    case "phy":
      return (
        <svg {...common}>
          <path d="M0 140 Q 40 100 80 140 T 160 140 T 240 140 T 320 140" fill="none" stroke="var(--ac)" strokeWidth="4" opacity=".85" />
          <circle cx="250" cy="60" r="34" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth="2" />
          <circle cx="250" cy="60" r="60" fill="none" stroke="#fff" strokeOpacity=".1" strokeWidth="2" />
          <path d="M180 30 L230 30 M222 24 L230 30 L222 36" stroke="#fff" strokeOpacity=".3" strokeWidth="3" fill="none" />
          <text x="18" y="40" fontSize="34" fill="#fff" opacity=".12" fontFamily="Georgia, serif">
            F = ma
          </text>
        </svg>
      );
    case "chem":
      return (
        <svg {...common}>
          <g fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="2.5">
            <ellipse cx="250" cy="70" rx="56" ry="20" />
            <ellipse cx="250" cy="70" rx="56" ry="20" transform="rotate(60 250 70)" />
            <ellipse cx="250" cy="70" rx="56" ry="20" transform="rotate(-60 250 70)" />
          </g>
          <circle cx="250" cy="70" r="9" fill="var(--ac)" />
          <path d="M40 120 l22 -13 l22 13 v26 l-22 13 l-22 -13z" fill="none" stroke="#fff" strokeOpacity=".14" strokeWidth="2.5" />
        </svg>
      );
    case "eng":
      return (
        <svg {...common}>
          <text x="170" y="150" fontSize="150" fill="#fff" opacity=".1" fontFamily="Georgia, serif" fontStyle="italic">
            Ab
          </text>
          <text x="24" y="60" fontSize="64" fill="var(--ac)" opacity=".6" fontFamily="Georgia, serif">
            “
          </text>
        </svg>
      );
  }
}

export function CourseCover({
  slug,
  title,
  thumbnailUrl,
  className,
}: {
  slug: string;
  title: string;
  thumbnailUrl: string | null;
  className?: string;
}) {
  const style = courseImageStyle(slug, thumbnailUrl);
  if ("backgroundImage" in style) {
    return <div aria-hidden="true" className={cn("relative", className)} style={style} />;
  }

  const art = courseArt(slug, title);
  return (
    <div
      aria-hidden="true"
      data-art={art.theme}
      className={cn(
        "@container relative isolate overflow-hidden text-white",
        "bg-[radial-gradient(80%_90%_at_85%_100%,color-mix(in_srgb,var(--g2)_65%,white),transparent_60%),linear-gradient(135deg,var(--g1),var(--g2))]",
        className,
      )}
      style={{ "--g1": art.from, "--g2": art.to, "--ac": art.accent } as React.CSSProperties}
    >
      <Motif theme={art.theme} />
      <svg viewBox="0 0 100 120" className="absolute right-[3%] bottom-0 z-[1] h-[80%]" aria-hidden="true">
        <circle cx="50" cy="40" r="22" fill="#f4d9c2" />
        <path d="M6 120c4-34 22-50 44-50s40 16 44 50z" fill="var(--ac)" />
      </svg>
      <div className="absolute top-[9%] right-[40%] bottom-[9%] left-[6%] z-[2] flex flex-col items-start gap-[1.6cqi]">
        {art.level && (
          <span className="rounded-full bg-[var(--ac)] px-[2.4cqi] font-display text-[4cqi] leading-[1.5] font-bold text-[#1a1a1a]">
            {art.level}
          </span>
        )}
        <b className="line-clamp-2 font-display text-[8.6cqi] leading-[1.25] font-bold [text-shadow:0_2px_12px_rgb(0_0_0/0.2)]">
          {art.name}
        </b>
        {art.subtitle && <small className="line-clamp-2 text-[4.2cqi] leading-[1.4] opacity-92">{art.subtitle}</small>}
        <em className="mt-auto flex items-center gap-[1.5cqi] text-[3.8cqi] not-italic">
          <i className="grid size-[5.6cqi] place-items-center rounded-[1.4cqi] bg-white text-[3.4cqi] font-extrabold not-italic text-[var(--g1)]">
            P
          </i>
          {SAMPLE_TUTOR}
        </em>
      </div>
    </div>
  );
}
