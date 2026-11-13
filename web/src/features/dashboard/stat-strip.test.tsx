// @vitest-environment jsdom
//
// StatStrip component tests.
//
// The strip leads with ONE composite completion figure — overall progress
// across every enrolled course, sum(completedCount) / sum(lessonCount) —
// backed by a hairline meter, with the three raw DashboardStats counters
// demoted to a muted supporting row.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import type { DashboardCourseView } from "./dashboard-course-view";
import { StatStrip } from "./stat-strip";

function courseView(lessonCount: number, completedCount: number): DashboardCourseView {
  return {
    slug: `course-${lessonCount}-${completedCount}`,
    title: "Course",
    description: null,
    thumbnailUrl: null,
    isExpired: false,
    chapterCount: 1,
    lessonCount,
    completedCount,
    percentComplete: lessonCount === 0 ? 0 : Math.round((completedCount / lessonCount) * 100),
    totalDurationLabel: null,
    nextUp: null,
  };
}

const STATS = { coursesInProgress: 2, coursesCompleted: 1, lessonsCompleted: 17 };

describe("StatStrip", () => {
  it("leads with the overall completion percentage across all enrolled courses", () => {
    // 12 of 24 lessons done across two courses -> 50%.
    render(<StatStrip stats={STATS} courses={[courseView(16, 8), courseView(8, 4)]} />);

    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("ความคืบหน้าโดยรวม")).toBeInTheDocument();

    const meter = screen.getByRole("progressbar");
    expect(meter).toHaveAttribute("aria-valuenow", "50");
    expect(meter).toHaveAttribute("aria-valuemin", "0");
    expect(meter).toHaveAttribute("aria-valuemax", "100");
    expect((meter.firstElementChild as HTMLElement).getAttribute("style") ?? "").toContain(
      "width: 50%",
    );
  });

  it("keeps the three raw counters as supporting detail", () => {
    render(<StatStrip stats={STATS} courses={[courseView(16, 8)]} />);

    expect(screen.getByText("กำลังเรียน 2 คอร์ส")).toBeInTheDocument();
    expect(screen.getByText("เรียนจบ 1 คอร์ส")).toBeInTheDocument();
    expect(screen.getByText("เรียนจบ 17 บทเรียน")).toBeInTheDocument();
  });

  // DESIGN hierarchy: "stats inform, they don't lead" — the headline figure
  // must stay smaller than a course-card title (text-base), which is what the
  // previous text-2xl strip broke.
  it("keeps the headline figure quieter than a course-card title", () => {
    render(<StatStrip stats={STATS} courses={[courseView(16, 8)]} />);

    const headline = screen.getByText("50%");
    expect(headline.className).toContain("text-xl");
    expect(headline.className).not.toMatch(/text-(2xl|3xl|4xl|5xl)/);
  });

  it("reports 0% rather than dividing by zero when no course has any lessons", () => {
    render(
      <StatStrip
        stats={{ coursesInProgress: 0, coursesCompleted: 0, lessonsCompleted: 0 }}
        courses={[courseView(0, 0)]}
      />,
    );

    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  });

  it("reports 0% for a learner with no enrolled courses at all", () => {
    render(
      <StatStrip
        stats={{ coursesInProgress: 0, coursesCompleted: 0, lessonsCompleted: 0 }}
        courses={[]}
      />,
    );

    expect(screen.getByText("0%")).toBeInTheDocument();
  });

  it("reports 100% when every lesson of every course is done", () => {
    render(
      <StatStrip
        stats={{ coursesInProgress: 0, coursesCompleted: 2, lessonsCompleted: 24 }}
        courses={[courseView(16, 16), courseView(8, 8)]}
      />,
    );

    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  });
});
