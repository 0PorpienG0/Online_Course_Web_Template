// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HEADER_SLOT } from "@/features/course-site/course-home-header";

import { deriveCourseHomeView } from "../_derive";
import { courseHomePrimary } from "../_fixtures";
import { courseHeaderVariants } from "./course-header-variants";
import { courseHeaderContract } from "./_contract";

// CourseHeader is LOCKED (round-4 pick: icon rows, promoted to
// features/course-site/course-home-header). This suite guards two things:
//   1. the board still exposes exactly the one locked language, wired to a real
//      component that renders the metadata tier; and
//   2. that locked component still satisfies the full round-4 CONTRACT
//      (_contract.tsx) AND the icon-language rules that won the pick — icons
//      monochrome + aria-hidden, tone in text not the glyph, every species
//      group anchored by a glyph.

const NOW = new Date("2026-07-15T12:00:00+07:00");
const primaryView = deriveCourseHomeView(courseHomePrimary, NOW);

const [locked] = courseHeaderVariants;

describe("courseHeaderVariants (locked)", () => {
  it("exposes exactly the one locked language, id v1, wired to a real component", () => {
    expect(courseHeaderVariants).toHaveLength(1);
    expect(locked.id).toBe("v1");
    expect(locked.name.trim().length).toBeGreaterThan(0);
    expect(locked.blurb.trim().length).toBeGreaterThan(0);
    expect(typeof locked.Component).toBe("function");
  });

  it("wires a component that renders the metadata tier", () => {
    const { container } = render(
      <locked.Component header={primaryView.header} budget={primaryView.budget} />,
    );
    expect(container.querySelector(`[data-slot="${HEADER_SLOT.tier}"]`)).not.toBeNull();
  });
});

describe("CourseHeader — the locked round-4 contract", () => {
  courseHeaderContract(locked.Component);
});

describe("CourseHeader — icon-language rules (the axis the pick settled)", () => {
  const renderPrimary = (budget = primaryView.budget) =>
    render(<locked.Component header={primaryView.header} budget={budget} />);

  it("anchors the metadata tier with multiple hairline icons", () => {
    const { container } = renderPrimary();
    const tier = container.querySelector(`[data-slot="${HEADER_SLOT.tier}"]`)!;
    expect(tier.querySelectorAll("svg").length).toBeGreaterThan(1);
  });

  it("renders every icon monochrome (text-muted-foreground) and aria-hidden — never colored or decorative", () => {
    const { container } = renderPrimary();
    const tier = container.querySelector(`[data-slot="${HEADER_SLOT.tier}"]`)!;
    const svgs = Array.from(tier.querySelectorAll("svg"));
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) {
      expect(svg.getAttribute("class") ?? "").toMatch(/\btext-muted-foreground\b/);
      expect(svg.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("stays icon-monochrome even when the budget is warning-toned (tone lives in text, not the glyph)", () => {
    const warningBudget = {
      usedSeconds: 6600,
      capSeconds: 7200,
      remainingSeconds: 600,
      usedPercent: 92,
      usedLabel: "1 ชั่วโมง 50 นาที",
      capLabel: "2 ชั่วโมง",
      remainingLabel: "10 นาที",
      tone: "red" as const,
    };
    const { container } = renderPrimary(warningBudget);
    const access = container.querySelector(`[data-slot="${HEADER_SLOT.access}"]`)!;
    const svgs = Array.from(access.querySelectorAll("svg"));
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) {
      expect(svg.getAttribute("class") ?? "").toMatch(/\btext-muted-foreground\b/);
      expect(svg.getAttribute("class") ?? "").not.toMatch(/text-warning/);
    }
  });

  it("anchors each species group's rows with an icon (progress, access, course all carry >=1 svg)", () => {
    const { container } = renderPrimary();
    const progress = container.querySelector(`[data-slot="${HEADER_SLOT.progress}"]`)!;
    const access = container.querySelector(`[data-slot="${HEADER_SLOT.access}"]`)!;
    const course = container.querySelector(`[data-slot="${HEADER_SLOT.course}"]`)!;
    expect(progress.querySelectorAll("svg").length).toBeGreaterThanOrEqual(1);
    expect(access.querySelectorAll("svg").length).toBeGreaterThanOrEqual(1);
    expect(course.querySelectorAll("svg").length).toBeGreaterThanOrEqual(1);
  });
});
