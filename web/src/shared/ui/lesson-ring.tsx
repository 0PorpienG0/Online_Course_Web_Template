// LessonRing — small circular SVG progress ring for a single lesson's
// watch-progress (0..100).
//
// Promoted (Phase 5 redesign, decision 4) from `course-home-outline.tsx`
// (course-home's card-per-chapter outline) once the watch-page rail
// (`course-outline.tsx`) needed the identical per-lesson meter. Moved as-is —
// same visual behavior, same single `value` prop, same a11y attrs — not
// redesigned.
//
// `-rotate-90` starts the arc at 12 o'clock instead of SVG's default 3
// o'clock; the two stacked <circle>s are the track (`stroke-muted`) and the
// progress arc (`stroke-primary`, drawn via `stroke-dasharray`/`-dashoffset`).

function progressBarProps(value: number, label?: string) {
  return {
    role: "progressbar" as const,
    "aria-valuenow": value,
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    ...(label ? { "aria-label": label } : {}),
  };
}

export function LessonRing({ value }: { value: number }) {
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - value / 100);

  return (
    <svg
      {...progressBarProps(value)}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      className="-rotate-90 shrink-0"
    >
      <circle cx="12" cy="12" r={radius} className="stroke-muted" strokeWidth="3" fill="none" />
      <circle
        cx="12"
        cy="12"
        r={radius}
        className="stroke-primary"
        strokeWidth="3"
        fill="none"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
      />
    </svg>
  );
}
