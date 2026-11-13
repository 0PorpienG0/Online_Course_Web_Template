import { cn } from "@/shared/utils/cn";
import { CountUp } from "./motion";

// N00's progress row: a thin bar with the percentage beside it. A finished
// course turns green.
export function ProgressLine({
  pct,
  finished = false,
  label,
}: {
  pct: number;
  finished?: boolean;
  /** Accessible name, e.g. "Course progress". */
  label: string;
}) {
  return (
    <div className="my-1 flex items-center gap-2.5">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-[5px] flex-1 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn("reveal-bar h-full rounded-full", finished ? "bg-success" : "bg-primary")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <b
        className={cn(
          "min-w-[34px] text-right text-[13px] font-semibold tabular-nums",
          finished ? "text-success-ink" : "text-foreground",
        )}
      >
        <CountUp value={pct} />%
      </b>
    </div>
  );
}
