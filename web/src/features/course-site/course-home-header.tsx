import Link from "next/link";
import {
  BookOpen,
  CalendarClock,
  CircleCheck,
  Clock,
  History,
  Layers,
  Timer,
  type LucideIcon,
} from "lucide-react";

import { courseImageStyle } from "@/features/course-site/course-visuals";
import { PageTitle } from "@/shared/ui/page-title";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils/cn";

import type { CourseHeaderView, WatchBudgetView } from "./course-home-view";

// ─────────────────────────────────────────────────────────────────────────
// CourseHeader — the LOCKED course-home header (redesign Phase 5).
//
// Picked from the round-4 board (kit/course): visual language B, "แถวข้อมูลนำ
// ด้วยไอคอน" (icon-anchored data rows). The frozen system it obeys — the
// round-1 hero, the species grouping progress -> access -> course, one content
// progress bar / no budget meter, and the DESIGN Security Tone semantics — was
// settled across rounds 3-4; this component keeps it and speaks it in the
// chosen language: a calm spec sheet where one hairline monochrome lucide glyph
// anchors each fact. Icons are strictly `text-muted-foreground` + `aria-hidden`;
// tone lives only in the text, never by recoloring a glyph (locked rule 5a, now
// in DESIGN.md).
//
// The `budget`/expiry ACCESS group is optional: the shipped courses/[slug] page
// still renders the standalone WatchBudgetSummary + expiry line (owned by the
// video-protect lane, redesign undecided), so it composes this header WITHOUT
// budget/expiry to avoid duplicating them. The board feeds the full access
// group, so the group's tone/grouping stays under test.
// ─────────────────────────────────────────────────────────────────────────

/** The props both the shipped page and the kit board render this header with. */
export interface CourseHeaderProps {
  header: CourseHeaderView;
  /**
   * The derived watch-budget view-model, or `null` to omit the access group's
   * budget line (an uncapped enrollment, or — in production — because the
   * standalone WatchBudgetSummary still owns that fact). The header never draws
   * a second meter for it: the budget is a FIGURE, one fact in the access group.
   */
  budget: WatchBudgetView | null;
}

/** The Thai copy, one source of truth for every fact the header states. */
export const HEADER_COPY = {
  /** progress group — recency prefix, e.g. "ดูล่าสุด <bucket>". */
  recencyPrefix: "ดูล่าสุด",
  /** progress group — "<n> จาก <N> บทเรียนที่เรียนจบแล้ว" pieces. */
  completedFrom: "จาก",
  completedLessonsSuffix: "บทเรียนที่เรียนจบแล้ว",
  finishedAll: "เรียนจบครบทุกบทเรียนแล้ว",
  /** access group — budget + expiry. */
  budgetRemainingPrefix: "เหลืออีก",
  budgetReached: "ใช้ครบแล้ว",
  expiryPrefix: "เข้าถึงได้ถึง",
  /** course group — the course's shape. */
  lessonsUnit: "บทเรียน",
  chaptersUnit: "บท",
  totalPrefix: "รวม",
} as const;

/** The tier + species-group `data-slot`s the board's contract scopes to. */
export const HEADER_SLOT = {
  tier: "course-header-meta",
  progress: "course-header-progress",
  access: "course-header-access",
  course: "course-header-course",
} as const;

/** The CTA verb, keyed off the derived resume label. */
export function resumeCopy(label: "Start" | "Continue"): string {
  return label === "Start" ? "เริ่มเรียน" : "ดูต่อ";
}

/** Expiry date, formatted the one way the header shows it. */
export function formatExpiry(date: Date): string {
  return date.toLocaleDateString();
}

/**
 * True once the watch budget has drained past the calm band. green reads
 * NEUTRAL; amber/red read `warning` — never `error`/destructive, because an
 * expected limit is not a failure (DESIGN Security Tone).
 */
export function isBudgetWarning(tone: WatchBudgetView["tone"]): boolean {
  return tone !== "green";
}

/** True once the budget is fully spent — the flat-copy ("ใช้ครบแล้ว") state. */
export function isBudgetReached(budget: WatchBudgetView): boolean {
  return budget.remainingSeconds <= 0;
}

/**
 * The course thumbnail, or DESIGN's "Media & Placeholders" fallback: a flat
 * `surface-2` (`bg-secondary`) tile with the course initial in `muted` — never
 * a gradient, never a broken <img>. Frozen (round 1).
 */
function CourseThumbnail({ header }: { header: CourseHeaderView }) {
  const hasImage = header.thumbnailUrl !== null;
  return (
    <div
      role={hasImage ? "img" : undefined}
      aria-label={hasImage ? header.title : undefined}
      aria-hidden={hasImage ? undefined : true}
      className={cn(
        "flex aspect-[21/9] w-full shrink-0 items-center justify-center overflow-hidden",
        !hasImage && "bg-secondary",
      )}
      style={courseImageStyle(header.slug, header.thumbnailUrl)}
    >
      {!hasImage && (
        <span aria-hidden className="text-5xl font-medium text-muted-foreground">
          {header.title.charAt(0)}
        </span>
      )}
    </div>
  );
}

/**
 * The ONE content progress bar — ember fill on a `muted` track. This is the
 * tier's only rail; the budget never draws a second one. A UI-boundary use of
 * ember (progress), not ember-as-text.
 */
export function ProgressBar({ percent, className }: { percent: number; className?: string }) {
  return (
    <div
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** The page's single CTA. Renders nothing for an empty course (no resume target). */
function ResumeButton({ header }: { header: CourseHeaderView }) {
  if (!header.resume) return null;
  return (
    <Link
      href={`/watch/${header.resume.lessonId}`}
      className={buttonVariants({ variant: "default" })}
    >
      {resumeCopy(header.resume.label)}
    </Link>
  );
}

/**
 * The frozen hero: banner, title, description, CTA — round 1's pick. `children`
 * is the metadata tier.
 */
export function HeroFrame({
  header,
  slot,
  children,
}: {
  header: CourseHeaderView;
  slot: string;
  children: React.ReactNode;
}) {
  return (
    <header data-slot={slot} className="overflow-hidden rounded-lg border border-border">
      <CourseThumbnail header={header} />

      <div className="space-y-4 bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <PageTitle className="break-words">{header.title}</PageTitle>
            {header.description && (
              <p className="max-w-2xl text-muted-foreground">{header.description}</p>
            )}
          </div>
          <ResumeButton header={header} />
        </div>

        {children}
      </div>
    </header>
  );
}

/**
 * The metadata tier wrapper. The `data-slot` is what the "exactly one figure
 * may exceed text-lg" ceiling guard (and the scarce-accent guard) scope to.
 */
export function MetaTier({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-slot={HEADER_SLOT.tier} className={cn("space-y-4", className)}>
      {children}
    </div>
  );
}

// ── icon-anchored data rows — the locked visual language ───────────────────

/** The row primitive every fact renders through: icon column + content column. */
function DataRow({
  icon: Icon,
  children,
  className,
}: {
  icon: LucideIcon;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

// progress row — the loudest row, carries the one lifted hero figure (2a).
function ProgressRow({ header }: { header: CourseHeaderView }) {
  // remainingCount is the exact signal; percentComplete is rounded and can
  // hit 100 while a lesson is still unfinished (e.g. 199/200 -> 99.5% -> 100).
  const finished = header.remainingCount === 0;

  return (
    <DataRow icon={CircleCheck}>
      <div className="space-y-2">
        {finished ? (
          <p className="text-lg font-semibold text-foreground">{HEADER_COPY.finishedAll}</p>
        ) : (
          <p className="flex flex-wrap items-baseline gap-2">
            <span className="font-heading text-3xl font-semibold tabular-nums text-foreground">
              {header.completedCount}
            </span>
            <span className="text-sm text-muted-foreground">
              {HEADER_COPY.completedFrom}{" "}
              <span className="tabular-nums">{header.lessonCount}</span>{" "}
              {HEADER_COPY.completedLessonsSuffix}
            </span>
          </p>
        )}
        <ProgressBar percent={header.percentComplete} />
      </div>
    </DataRow>
  );
}

function RecencyRow({ label }: { label: string }) {
  return (
    <DataRow icon={History} className="items-center">
      <p className="text-sm text-muted-foreground">
        {HEADER_COPY.recencyPrefix} <span className="tabular-nums">{label}</span>
      </p>
    </DataRow>
  );
}

function BudgetRow({ budget }: { budget: WatchBudgetView }) {
  const warning = isBudgetWarning(budget.tone);
  const reached = isBudgetReached(budget);
  return (
    <DataRow icon={Timer} className="items-center">
      <p className={cn("text-sm text-foreground", warning && "text-warning")}>
        {reached ? (
          HEADER_COPY.budgetReached
        ) : (
          <>
            {HEADER_COPY.budgetRemainingPrefix}{" "}
            <span className="tabular-nums">{budget.remainingLabel}</span>
          </>
        )}
      </p>
    </DataRow>
  );
}

function ExpiryRow({ expiresAt }: { expiresAt: Date }) {
  return (
    <DataRow icon={CalendarClock} className="items-center">
      <p className="text-sm text-foreground">
        {HEADER_COPY.expiryPrefix} <span className="tabular-nums">{formatExpiry(expiresAt)}</span>
      </p>
    </DataRow>
  );
}

function CourseRows({ header }: { header: CourseHeaderView }) {
  return (
    <div className="space-y-2">
      <DataRow icon={BookOpen} className="items-center">
        <p className="text-sm text-foreground">
          <span className="tabular-nums">{header.lessonCount}</span> {HEADER_COPY.lessonsUnit}
        </p>
      </DataRow>
      <DataRow icon={Layers} className="items-center">
        <p className="text-sm text-foreground">
          <span className="tabular-nums">{header.chapterCount}</span> {HEADER_COPY.chaptersUnit}
        </p>
      </DataRow>
      {header.courseTotalLabel && (
        <DataRow icon={Clock} className="items-center">
          <p className="text-sm text-foreground">
            {HEADER_COPY.totalPrefix}{" "}
            <span className="tabular-nums">{header.courseTotalLabel}</span>
          </p>
        </DataRow>
      )}
    </div>
  );
}

/**
 * The locked course-home header. Progress leads, then the optional access group
 * (budget + expiry), then the course's shape — each fact a spec-sheet row under
 * a hairline monochrome glyph.
 */
export function CourseHeader({ header, budget }: CourseHeaderProps) {
  return (
    <HeroFrame header={header} slot="course-header-icon-rows">
      <MetaTier className="space-y-3">
        <div data-slot={HEADER_SLOT.progress} className="space-y-2">
          <ProgressRow header={header} />
          {header.lastWatchedLabel && <RecencyRow label={header.lastWatchedLabel} />}
        </div>

        {(budget || header.expiresAt) && (
          <div
            data-slot={HEADER_SLOT.access}
            className="space-y-2 border-t border-border pt-3"
          >
            {budget && <BudgetRow budget={budget} />}
            {header.expiresAt && <ExpiryRow expiresAt={header.expiresAt} />}
          </div>
        )}

        <div data-slot={HEADER_SLOT.course} className="border-t border-border pt-3">
          <CourseRows header={header} />
        </div>
      </MetaTier>
    </HeroFrame>
  );
}
