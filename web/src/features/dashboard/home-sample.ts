/**
 * SAMPLE data for the home dashboard's activity tiles (minutes per day, the
 * 16-week heatmap, the day streak and today's goal).
 *
 * The platform does not record any of this yet — it stores per-lesson
 * progress only (see LEARNING-DATA-PLAN.md). The user asked for the N00
 * mockup's tiles anyway, filled with placeholder numbers until a data source
 * exists; every tile that reads from here shows a "Sample" tag. Replace this
 * module with a real loader when daily watch logs exist — the shape is the
 * contract the tiles render.
 *
 * Pure and deterministic: the same `now` always gives the same numbers, so
 * server render and hydration agree.
 */
import { HOME_TIME_ZONE } from "./home-model";

export interface SampleDay {
  /** Short weekday, e.g. "Fri". */
  label: string;
  minutes: number;
}

export interface SampleHeatCell {
  /** "Fri 13 Nov" */
  label: string;
  /** null = a day after today (the grid always ends on a full week). */
  minutes: number | null;
  today: boolean;
}

export interface HomeActivitySample {
  /** The last 7 days, oldest first; the last entry is today. */
  week: SampleDay[];
  weekMinutes: number;
  /** Change vs. the week before, in percent (rounded). */
  weekDeltaPct: number;
  /** 16 columns × 7 rows, column-major, oldest week first. */
  heatmap: SampleHeatCell[];
  /** Month labels: [column index, "Nov"]. */
  heatmapMonths: [number, string][];
  heatmapStudyDays: number;
  heatmapMinutes: number;
  streakDays: number;
  bestStreakDays: number;
  goalMinutes: number;
  todayMinutes: number;
}

/** Minutes per day for the last 7 days, oldest first (today last). */
const WEEK_MINUTES = [25, 40, 0, 12, 18, 21, 11];
const LAST_WEEK_MINUTES = 102;
const BEST_STREAK = 9;
const GOAL_MINUTES = 20;
const HEAT_WEEKS = 16;

const DAY = 86_400_000;

function bangkokParts(at: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: HOME_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { weekday: get("weekday"), day: get("day"), month: get("month").replace("Sept", "Sep") };
}

/** Index of the weekday in Bangkok, Sunday = 0. */
function bangkokWeekday(at: Date): number {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(bangkokParts(at).weekday);
}

/** A stable pseudo-random minutes value for a day (the mockup's formula). */
function heatMinutes(i: number): number {
  const v = (i * 7919 + i * i * 31) % 13;
  return v < 5 ? 0 : v < 8 ? 4 + v : v < 10 ? 12 + v : v < 12 ? 20 + v * 2 : 58;
}

export function buildActivitySample(now: Date = new Date()): HomeActivitySample {
  const week = WEEK_MINUTES.map((minutes, i) => ({
    label: bangkokParts(new Date(now.getTime() - (WEEK_MINUTES.length - 1 - i) * DAY)).weekday,
    minutes,
  }));
  const weekMinutes = WEEK_MINUTES.reduce((a, m) => a + m, 0);

  let streakDays = 0;
  for (let i = WEEK_MINUTES.length - 1; i >= 0 && WEEK_MINUTES[i] > 0; i--) streakDays++;

  // Heatmap: columns are weeks (Sun..Sat), the last column holds today.
  const todayRow = bangkokWeekday(now);
  const cells = HEAT_WEEKS * 7;
  const todayIndex = (HEAT_WEEKS - 1) * 7 + todayRow;
  const heatmap: SampleHeatCell[] = [];
  const heatmapMonths: [number, string][] = [];
  let lastMonth = "";
  for (let i = 0; i < cells; i++) {
    const at = new Date(now.getTime() - (todayIndex - i) * DAY);
    const { weekday, day, month } = bangkokParts(at);
    if (i % 7 === 0) {
      if (lastMonth && month !== lastMonth) heatmapMonths.push([i / 7, month]);
      lastMonth = month;
    }
    const future = i > todayIndex;
    // The last 7 days match the week chart so the tiles agree.
    const fromEnd = todayIndex - i;
    const minutes = future ? null : fromEnd < WEEK_MINUTES.length ? WEEK_MINUTES[WEEK_MINUTES.length - 1 - fromEnd] : heatMinutes(i);
    heatmap.push({ label: `${weekday} ${day} ${month}`, minutes, today: i === todayIndex });
  }
  const studied = heatmap.filter((c) => (c.minutes ?? 0) > 0);

  return {
    week,
    weekMinutes,
    weekDeltaPct: Math.round(((weekMinutes - LAST_WEEK_MINUTES) / LAST_WEEK_MINUTES) * 100),
    heatmap,
    heatmapMonths,
    heatmapStudyDays: studied.length,
    heatmapMinutes: studied.reduce((a, c) => a + (c.minutes ?? 0), 0),
    streakDays,
    bestStreakDays: Math.max(BEST_STREAK, streakDays),
    goalMinutes: GOAL_MINUTES,
    todayMinutes: WEEK_MINUTES[WEEK_MINUTES.length - 1],
  };
}

/** Heatmap shade, 0 (none) to 4 (45+ minutes). */
export function heatLevel(minutes: number): 0 | 1 | 2 | 3 | 4 {
  return minutes === 0 ? 0 : minutes < 15 ? 1 : minutes < 30 ? 2 : minutes < 45 ? 3 : 4;
}
