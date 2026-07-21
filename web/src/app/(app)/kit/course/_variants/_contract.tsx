import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { deriveCourseHomeView } from "../_derive";
import { courseHomeFresh, courseHomePrimary } from "../_fixtures";
import type { WatchBudgetView } from "../_derive";
import type { CourseHeaderVariantProps } from "./types";
import { HEADER_COPY, HEADER_SLOT } from "@/features/course-site/course-home-header";

// ─────────────────────────────────────────────────────────────────────────
// The CourseHeader ROUND-4 shared contract.
//
// Round 4 reopened one axis — the metadata tier's VISUAL LANGUAGE (stat tiles
// / icon rows / featured panel). Everything else is frozen, and "creative" is
// not license to drop a fact, invent a second progress bar, reword the copy,
// or make an expected limit read as an error. This module is the frozen part,
// expressed as tests: every language calls `courseHeaderContract(Component)`
// inside its own `describe`, so a language proves itself end-to-end in
// isolation, and the board's array test re-runs it across all three.
//
// What changed from round 3 (per the round-4 lock, 1a·2a·3a·4rec·5a·6a):
//   • The budget is a FIGURE, not necessarily a `Badge`. The contract no
//     longer requires `data-slot="badge"`; it requires the budget copy in the
//     access group, no second progressbar, and tone via a `*-warning` class.
//   • The text-lg ceiling flips from "nothing exceeds text-lg" to "EXACTLY
//     ONE figure exceeds it" — the lifted completion number (2a), a numeric
//     hero in the heading face.
// ─────────────────────────────────────────────────────────────────────────

const NOW = new Date("2026-07-15T12:00:00+07:00");

/** A capped-budget view-model with a green default; override per assertion. */
export function makeBudget(overrides: Partial<WatchBudgetView> = {}): WatchBudgetView {
  return {
    usedSeconds: 3600,
    capSeconds: 7200,
    remainingSeconds: 3600,
    usedPercent: 50,
    usedLabel: "1 ชั่วโมง",
    capLabel: "2 ชั่วโมง",
    remainingLabel: "1 ชั่วโมง",
    tone: "green",
    ...overrides,
  };
}

const OVERSIZED = ".text-xl, .text-2xl, .text-3xl, .text-4xl, .text-5xl";

/** True if `root` or any descendant carries a `bg/text/border/ring-warning` class. */
function hasWarningTone(root: Element): boolean {
  const nodes = [root, ...Array.from(root.querySelectorAll("*"))];
  return nodes.some(
    (el) =>
      typeof el.className === "string" && /(?:bg|text|border|ring)-warning/.test(el.className),
  );
}

/**
 * Every shared assertion a CourseHeader visual language must satisfy. Call it
 * inside a `describe`; it registers the `it`s against the given Component.
 */
export function courseHeaderContract(Component: React.ComponentType<CourseHeaderVariantProps>) {
  const primaryView = deriveCourseHomeView(courseHomePrimary, NOW);
  const freshView = deriveCourseHomeView(courseHomeFresh, NOW);

  const renderPrimary = (budget = primaryView.budget) =>
    render(<Component header={primaryView.header} budget={budget} />);
  const renderFresh = () =>
    render(<Component header={freshView.header} budget={freshView.budget} />);

  // ── identity & CTA (the frozen hero) ──────────────────────────────────

  it("renders the long-wrapping Thai title and description (primary)", () => {
    renderPrimary();
    expect(screen.getByText(primaryView.header.title)).toBeInTheDocument();
    expect(screen.getByText(primaryView.header.description!)).toBeInTheDocument();
  });

  it('renders the "Continue" CTA linking to the resume lesson (primary)', () => {
    renderPrimary();
    const resume = primaryView.header.resume!;
    expect(resume.label).toBe("Continue");
    expect(screen.getByRole("link", { name: "ดูต่อ" })).toHaveAttribute(
      "href",
      `/watch/${resume.lessonId}`,
    );
  });

  it('renders the "Start" CTA linking to the first lesson (fresh)', () => {
    renderFresh();
    const resume = freshView.header.resume!;
    expect(resume.label).toBe("Start");
    expect(screen.getByRole("link", { name: "เริ่มเรียน" })).toHaveAttribute(
      "href",
      `/watch/${resume.lessonId}`,
    );
  });

  it("survives an empty course (no resume) without rendering a dead CTA", () => {
    render(<Component header={{ ...primaryView.header, resume: null }} budget={primaryView.budget} />);
    expect(screen.queryByRole("link", { name: /ดูต่อ|เริ่มเรียน/ })).not.toBeInTheDocument();
  });

  // ── the ONE content progress bar (never two) ──────────────────────────

  it("renders exactly one content progress bar at percentComplete (primary)", () => {
    const { container } = renderPrimary();
    const bars = container.querySelectorAll('[role="progressbar"]');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveAttribute("aria-valuenow", String(primaryView.header.percentComplete));
  });

  it("renders the content bar at 0% without inventing progress (fresh)", () => {
    const { container } = renderFresh();
    expect(freshView.header.percentComplete).toBe(0);
    const bars = container.querySelectorAll('[role="progressbar"]');
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveAttribute("aria-valuenow", "0");
  });

  it("draws no second meter for the budget — still exactly one progressbar when capped", () => {
    const { container } = renderPrimary(makeBudget({ remainingSeconds: 1800, remainingLabel: "30 นาที" }));
    expect(container.querySelectorAll('[role="progressbar"]')).toHaveLength(1);
    const access = container.querySelector(`[data-slot="${HEADER_SLOT.access}"]`);
    expect(access).not.toBeNull();
    expect(access!.textContent).toContain(HEADER_COPY.budgetRemainingPrefix);
    expect(access!.textContent).toContain("30 นาที");
  });

  // ── budget tone (green neutral / amber-red warning / reached flat copy) ─

  it("reads neutral (no warning tone) when the budget tone is green", () => {
    const { container } = renderPrimary(makeBudget({ tone: "green", remainingSeconds: 3600 }));
    const access = container.querySelector(`[data-slot="${HEADER_SLOT.access}"]`)!;
    expect(hasWarningTone(access)).toBe(false);
  });

  it("reads warning-toned when the budget tone is amber", () => {
    const { container } = renderPrimary(
      makeBudget({ tone: "amber", remainingSeconds: 600, remainingLabel: "10 นาที" }),
    );
    const access = container.querySelector(`[data-slot="${HEADER_SLOT.access}"]`)!;
    expect(hasWarningTone(access)).toBe(true);
  });

  it("reads warning-toned when the budget tone is red", () => {
    const { container } = renderPrimary(
      makeBudget({ tone: "red", remainingSeconds: 60, remainingLabel: "1 นาที" }),
    );
    const access = container.querySelector(`[data-slot="${HEADER_SLOT.access}"]`)!;
    expect(hasWarningTone(access)).toBe(true);
  });

  it("renders a reached budget as flat factual copy, warning-toned, never destructive", () => {
    const { container } = renderPrimary(
      makeBudget({ tone: "red", remainingSeconds: 0, remainingLabel: "0 นาที", usedPercent: 100 }),
    );
    expect(screen.getByText(HEADER_COPY.budgetReached)).toBeInTheDocument();
    expect(screen.queryByText("หมด!")).not.toBeInTheDocument();

    const access = container.querySelector(`[data-slot="${HEADER_SLOT.access}"]`)!;
    expect(hasWarningTone(access)).toBe(true);

    for (const el of Array.from(container.querySelectorAll("*"))) {
      if (typeof el.className === "string") {
        expect(el.className).not.toMatch(/bg-destructive/);
      }
    }
  });

  // ── species grouping (frozen: progress -> access -> course) ────────────

  it("groups the budget and expiry adjacently in the access group, apart from the course group", () => {
    const { container } = renderPrimary(makeBudget());
    expect(primaryView.header.expiresAt).not.toBeNull();

    const access = container.querySelector(`[data-slot="${HEADER_SLOT.access}"]`);
    expect(access).not.toBeNull();
    const text = access!.textContent ?? "";
    expect(text).toContain(HEADER_COPY.budgetRemainingPrefix);
    expect(text).toContain(HEADER_COPY.expiryPrefix);
    // The lesson-count chip belongs to the course group, not access.
    expect(text).not.toContain(`${primaryView.header.lessonCount} ${HEADER_COPY.lessonsUnit}`);
  });

  it("renders nothing for the access group when uncapped AND lifetime (fresh)", () => {
    expect(freshView.budget).toBeNull();
    expect(freshView.header.expiresAt).toBeNull();

    const { container } = renderFresh();
    const access = container.querySelector(`[data-slot="${HEADER_SLOT.access}"]`);
    expect(access === null || access.textContent === "").toBe(true);
    expect(screen.queryByText(new RegExp(HEADER_COPY.budgetRemainingPrefix))).not.toBeInTheDocument();
    expect(screen.queryByText(new RegExp(HEADER_COPY.expiryPrefix))).not.toBeInTheDocument();
  });

  it("states the course's lesson and chapter counts in the course group", () => {
    const { container } = renderPrimary();
    const course = container.querySelector(`[data-slot="${HEADER_SLOT.course}"]`);
    expect(course).not.toBeNull();
    const text = course!.textContent ?? "";
    expect(text).toContain(String(primaryView.header.lessonCount));
    expect(text).toContain(String(primaryView.header.chapterCount));
  });

  it("labels the last-watched recency in the progress group (primary)", () => {
    const { container } = renderPrimary();
    expect(primaryView.header.lastWatchedLabel).not.toBeNull();
    const progress = container.querySelector(`[data-slot="${HEADER_SLOT.progress}"]`);
    expect(progress).not.toBeNull();
    expect(progress!.textContent).toContain(HEADER_COPY.recencyPrefix);
    expect(progress!.textContent).toContain(primaryView.header.lastWatchedLabel!);
  });

  it("invents no recency when the course was never watched (fresh)", () => {
    renderFresh();
    expect(freshView.header.lastWatchedLabel).toBeNull();
    expect(screen.queryByText(new RegExp(HEADER_COPY.recencyPrefix))).not.toBeInTheDocument();
  });

  it("renders the access-until date for the expiring primary fixture", () => {
    renderPrimary();
    expect(primaryView.header.expiresAt).not.toBeNull();
    expect(screen.getByText(new RegExp(HEADER_COPY.expiryPrefix))).toBeInTheDocument();
  });

  it("renders nothing about expiry for the lifetime fresh fixture", () => {
    renderFresh();
    expect(freshView.header.expiresAt).toBeNull();
    expect(screen.queryByText(new RegExp(HEADER_COPY.expiryPrefix))).not.toBeInTheDocument();
  });

  // ── media safety ──────────────────────────────────────────────────────

  it("never renders a broken <img> for the no-thumbnail primary fixture", () => {
    const { container } = renderPrimary();
    expect(primaryView.header.thumbnailUrl).toBeNull();
    for (const img of Array.from(container.querySelectorAll("img"))) {
      expect(img.getAttribute("src")).toBeTruthy();
    }
  });

  it("never renders a broken <img> for the thumbnail-present fresh fixture", () => {
    const { container } = renderFresh();
    for (const img of Array.from(container.querySelectorAll("img"))) {
      expect(img.getAttribute("src")).toBeTruthy();
    }
  });

  // ── the frozen restraint rules ────────────────────────────────────────

  it("never spends the scarce ember accent inside the metadata tier", () => {
    const { container } = renderPrimary();
    const tier = container.querySelector(`[data-slot="${HEADER_SLOT.tier}"]`)!;
    for (const el of Array.from(tier.querySelectorAll("*"))) {
      if (typeof el.className === "string") {
        expect(el.className).not.toMatch(/\bbg-accent\b/);
        expect(el.className).not.toMatch(/\bbg-ember-soft\b/);
        expect(el.className).not.toMatch(/\btext-ember-ink\b/);
      }
    }
  });

  it("lifts EXACTLY ONE figure above text-lg — a numeric hero in the heading face (primary)", () => {
    const { container } = renderPrimary();
    const tier = container.querySelector(`[data-slot="${HEADER_SLOT.tier}"]`)!;
    const oversized = Array.from(tier.querySelectorAll(OVERSIZED));
    expect(oversized).toHaveLength(1);
    const figure = oversized[0];
    expect(figure.className).toMatch(/tabular-nums/);
    expect(figure.className).toMatch(/font-heading|font-display/);
  });

  it("lifts at most one figure above text-lg (fresh)", () => {
    const { container } = renderFresh();
    const tier = container.querySelector(`[data-slot="${HEADER_SLOT.tier}"]`)!;
    expect(tier.querySelectorAll(OVERSIZED).length).toBeLessThanOrEqual(1);
  });
}
