import { ClockIcon, FlameIcon, TargetIcon } from "@/shared/ui/n00-icons";

import { cn } from "@/shared/utils/cn";
import { heatLevel, type HomeActivitySample } from "../home-sample";
import { CountUp } from "./motion";

// The three bento tiles beside the Continue card, exactly as in the N00
// mockup: minutes watched (7-day line), the last 16 weeks (heatmap), and the
// day streak with today's goal. The platform does not record daily activity
// yet, so they render SAMPLE numbers (`home-sample.ts`) and say so with a
// "Sample" tag on each tile.

const TILE =
  "reveal-item min-w-0 rounded-[20px] bg-card p-[18px] shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_12px_28px_-20px_rgb(0_0_0/0.3)]";

export function SampleTag() {
  return (
    <span className="inline-flex items-center rounded-full bg-[#fff3d6] px-[7px] py-px text-[11.5px] leading-[1.5] font-medium whitespace-nowrap text-[#7a5200]">
      Sample
    </span>
  );
}

function Kicker({ icon: Icon, children }: { icon?: typeof ClockIcon; children: React.ReactNode }) {
  return (
    <p className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px] leading-normal font-medium text-muted-foreground">
      {Icon && <Icon className="size-4 text-primary" aria-hidden="true" />}
      {children}
      <SampleTag />
    </p>
  );
}

const style = (delay: number) => ({ "--d": delay }) as React.CSSProperties;

/* ---------- Minutes watched: 7-day area line ---------- */

const CHART_MAX = 60;
const yOf = (m: number) => 12 + (1 - Math.min(m, CHART_MAX) / CHART_MAX) * 100;

export function MinutesTile({ sample, delay }: { sample: HomeActivitySample; delay: number }) {
  const n = sample.week.length;
  const pts = sample.week.map((d, i) => [((i + 0.5) / n) * 700, yOf(d.minutes)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts[n - 1][0].toFixed(1)} 120 L${pts[0][0].toFixed(1)} 120Z`;
  const up = sample.weekDeltaPct >= 0;

  return (
    <div className={cn(TILE, "md:col-start-2 md:row-start-1")} style={style(delay)}>
      <Kicker>Minutes watched</Kicker>
      <div className="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className="text-4xl leading-[1.2] font-semibold tracking-[-0.025em] text-foreground tabular-nums">
          <CountUp value={sample.weekMinutes} />
        </span>
        <span
          className={cn(
            "inline-flex rounded-full px-2 py-0.5 text-xs leading-normal font-semibold whitespace-nowrap tabular-nums",
            up ? "bg-[#e1f4e7] text-[#0f5f35]" : "bg-muted text-muted-foreground",
          )}
        >
          {up ? "+" : ""}
          {sample.weekDeltaPct}%
        </span>
      </div>
      <div
        className="relative mb-6 h-[120px]"
        role="img"
        aria-label={`Minutes watched, last 7 days: ${sample.week.map((d) => `${d.label} ${d.minutes}`).join(", ")}`}
      >
        <svg viewBox="0 0 700 120" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
          <path d={area} className="fill-primary/14" />
          <path
            d={line}
            fill="none"
            className="stroke-primary"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="absolute inset-0 grid grid-cols-7" aria-hidden="true">
          {sample.week.map((d, i) => {
            const top = `${((yOf(d.minutes) / 120) * 100).toFixed(1)}%`;
            const last = i === n - 1;
            return (
              <span key={i} className="group/pt relative">
                <span className="absolute inset-y-0 left-1/2 w-px bg-foreground opacity-0 transition-opacity group-hover/pt:opacity-20" />
                <i
                  className={cn(
                    "absolute left-1/2 -mt-[5px] -ml-[5px] size-2.5 rounded-full border-[2.5px] border-primary bg-card transition-opacity",
                    last ? "opacity-100" : "opacity-0 group-hover/pt:opacity-100",
                  )}
                  style={{ top }}
                />
                <span
                  className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rounded-[7px] bg-[#16161a] px-2 py-1 text-xs leading-[1.4] font-medium whitespace-nowrap text-white opacity-0 shadow-[0_6px_16px_rgb(0_0_0/0.2)] transition-opacity group-hover/pt:opacity-100"
                  style={{ top: `calc(${top} - 38px)` }}
                >
                  {d.label} · {d.minutes} min
                </span>
                <b className="absolute inset-x-0 -bottom-6 text-center text-[11.5px] font-medium text-muted-foreground">
                  {d.label[0]}
                </b>
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------- Last 16 weeks: heatmap ---------- */

const HEAT = [
  "bg-foreground/[0.09]",
  "bg-[color-mix(in_oklch,var(--brand)_26%,white)]",
  "bg-[color-mix(in_oklch,var(--brand)_48%,white)]",
  "bg-[color-mix(in_oklch,var(--brand)_72%,white)]",
  "bg-primary",
] as const;

export function HeatmapTile({ sample, delay }: { sample: HomeActivitySample; delay: number }) {
  return (
    <div className={cn(TILE, "md:col-start-3 md:row-start-1")} style={style(delay)}>
      <Kicker>Last 16 weeks</Kicker>
      <div className="grid min-w-0 gap-1.5">
        <div className="grid h-[18px] grid-cols-16 gap-[3px] text-[11.5px] leading-[18px] text-muted-foreground" aria-hidden="true">
          {sample.heatmapMonths.map(([col, month]) => (
            <span key={col} className="whitespace-nowrap" style={{ gridColumn: col + 1 }}>
              {month}
            </span>
          ))}
        </div>
        <div
          className="grid grid-flow-col grid-cols-16 grid-rows-7 gap-[3px]"
          role="img"
          aria-label={`Last 16 weeks: studied on ${sample.heatmapStudyDays} days, ${sample.heatmapMinutes} minutes in total`}
        >
          {sample.heatmap.map((cell, i) =>
            cell.minutes == null ? (
              <i key={i} className="block aspect-square rounded-[3px] border border-dashed border-foreground/18" />
            ) : (
              <i
                key={i}
                data-t={`${cell.label} · ${cell.minutes ? `${cell.minutes} min` : "no study"}`}
                className={cn(
                  "n00-tip relative block aspect-square rounded-[3px] hover:z-[3] hover:outline-2 hover:outline-offset-1 hover:outline-foreground",
                  HEAT[heatLevel(cell.minutes)],
                  cell.today && "outline-2 outline-offset-1 outline-foreground",
                )}
              />
            ),
          )}
        </div>
        <div className="flex items-center justify-end gap-[3px] text-[11.5px] text-muted-foreground" aria-hidden="true">
          <span className="mx-1">Less</span>
          {HEAT.map((c) => (
            <i key={c} className={cn("block size-[11px] rounded-[3px]", c)} />
          ))}
          <span className="mx-1">More</span>
        </div>
      </div>
    </div>
  );
}

/* ---------- Day streak + today's goal ---------- */

export function StreakGoalTile({ sample, delay }: { sample: HomeActivitySample; delay: number }) {
  const segment = sample.goalMinutes / 4;
  const left = Math.max(0, sample.goalMinutes - sample.todayMinutes);
  return (
    <div className={cn(TILE, "md:col-span-2 md:col-start-2 md:row-start-2")} style={style(delay)}>
      <div className="mb-3.5 flex items-center gap-3">
        <span className="grid size-11 flex-none place-items-center rounded-[14px] bg-[#fff1e4] text-[#f0782a]">
          <FlameIcon className="size-6 fill-current" strokeWidth={0} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <b className="text-lg font-bold text-foreground tabular-nums">
            <CountUp value={sample.streakDays} />
            -day streak
          </b>
          <p className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground tabular-nums">
            Best {sample.bestStreakDays} days · study today to keep it <SampleTag />
          </p>
        </div>
      </div>
      <ol className="grid grid-cols-7 gap-1 text-center" aria-label="This week">
        {sample.week.map((d, i) => {
          const today = i === sample.week.length - 1;
          const on = d.minutes > 0;
          return (
            <li key={i} className="grid justify-items-center gap-1">
              <span
                className={cn(
                  "grid size-[34px] place-items-center rounded-full",
                  today
                    ? "bg-[#f0782a] text-white shadow-[0_6px_14px_-6px_#f0782a]"
                    : on
                      ? "bg-[#fff1e4] text-[#f0782a]"
                      : "bg-[#eef0f3] text-[#b8bcc6]",
                )}
              >
                <FlameIcon className="size-[18px] fill-current" strokeWidth={0} aria-hidden="true" />
              </span>
              <small className={cn("text-[11.5px]", today ? "font-bold text-foreground" : "text-muted-foreground")}>
                {d.label}
                <span className="sr-only">{on ? `, studied ${d.minutes} min` : ", no study"}</span>
              </small>
            </li>
          );
        })}
      </ol>

      <hr className="my-4 border-border" />

      <p className="mb-0.5 flex items-center gap-2 text-[13px] font-medium text-foreground">
        <TargetIcon className="size-4 text-primary" aria-hidden="true" />
        Today&apos;s goal
      </p>
      <p className="mb-2.5 text-[13.5px] leading-normal text-muted-foreground">
        Watch {sample.goalMinutes} minutes today to keep your streak going
      </p>
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className="text-4xl leading-[1.2] font-semibold tracking-[-0.025em] text-foreground tabular-nums">
          <CountUp value={sample.todayMinutes} />
          <small className="ml-1.5 text-[15px] font-medium tracking-normal text-muted-foreground">
            / {sample.goalMinutes} min today
          </small>
        </span>
        <SampleTag />
      </p>
      <div
        className="mt-2.5 grid grid-cols-4 gap-1.5"
        role="progressbar"
        aria-label="Today's goal"
        aria-valuenow={sample.todayMinutes}
        aria-valuemin={0}
        aria-valuemax={sample.goalMinutes}
      >
        {[0, 1, 2, 3].map((k) => {
          const fill = Math.min(1, Math.max(0, (sample.todayMinutes - k * segment) / segment));
          return (
            <i key={k} className="block h-3 overflow-hidden rounded-md bg-[#eceef3]">
              <b className="reveal-bar block h-full rounded-md bg-[#22b573]" style={{ width: `${fill * 100}%` }} />
            </i>
          );
        })}
      </div>
      <p className="mt-2 text-[12.5px] text-muted-foreground tabular-nums">
        {left > 0 ? `${left} more minutes to go` : "Goal reached for today"}
      </p>
    </div>
  );
}
