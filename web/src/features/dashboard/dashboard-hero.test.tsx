// @vitest-environment jsdom
//
// DashboardHero component tests.
//
// The hero is the "continue learning" banner at the top of the dashboard. It
// leads with the NEXT LESSON title at hero scale, with the course + chapter
// as context, a segmented per-lesson progress rail, and one primary
// Start/Continue button linking to /watch/{lessonId}.
//
// Behavioral only, with two exceptions where a DESIGN rule IS the markup: the
// banned gradient scrim, and the rail's segment-count fallback.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import type { DashboardCourseView } from "./dashboard-course-view";
import { DashboardHero } from "./dashboard-hero";

function makeView(overrides: Partial<DashboardCourseView> = {}): DashboardCourseView {
  return {
    slug: "react-fundamentals",
    title: "React พื้นฐาน",
    description: null,
    thumbnailUrl: null,
    isExpired: false,
    chapterCount: 3,
    lessonCount: 8,
    completedCount: 3,
    percentComplete: 38,
    totalDurationLabel: "3 ชม. 20 นาที",
    nextUp: {
      lessonId: "lesson-4",
      lessonTitle: "State และ Props",
      chapterTitle: "บทที่ 2: องค์ประกอบพื้นฐาน",
      label: "Continue",
    },
    ...overrides,
  };
}

describe("DashboardHero", () => {
  it("leads with the next-lesson title and links to /watch/{lessonId}", () => {
    render(<DashboardHero view={makeView()} />);

    const title = screen.getByText("State และ Props");
    expect(title).toBeInTheDocument();
    expect(title.tagName).toBe("H2");

    const link = screen.getByRole("link", { name: /Continue/ });
    expect(link).toHaveAttribute("href", "/watch/lesson-4");
  });

  it("shows the course title and chapter as context, and the progress readout", () => {
    render(<DashboardHero view={makeView()} />);

    expect(screen.getByText(/React พื้นฐาน/)).toBeInTheDocument();
    expect(screen.getByText(/บทที่ 2: องค์ประกอบพื้นฐาน/)).toBeInTheDocument();
    expect(screen.getByText("3 / 8 บทเรียน")).toBeInTheDocument();
    expect(screen.getByText("3 ชม. 20 นาที")).toBeInTheDocument();
  });

  it("renders a Start label + link for a not-yet-started course", () => {
    render(
      <DashboardHero
        view={makeView({
          completedCount: 0,
          percentComplete: 0,
          nextUp: {
            lessonId: "lesson-1",
            lessonTitle: "แนะนำคอร์ส",
            chapterTitle: "บทที่ 1: เริ่มต้น",
            label: "Start",
          },
        })}
      />,
    );

    expect(screen.getByRole("link", { name: /Start/ })).toHaveAttribute("href", "/watch/lesson-1");
  });

  it("never renders the literal word 'Resume'", () => {
    const { container } = render(<DashboardHero view={makeView()} />);

    expect(container.textContent ?? "").not.toMatch(/Resume/);
  });

  // A dead CTA is worse than no CTA.
  it("falls back to the course title and a calm note, with no /watch/ link, for a zero-lesson course", () => {
    const { container } = render(
      <DashboardHero
        view={makeView({ lessonCount: 0, completedCount: 0, percentComplete: 0, nextUp: null })}
      />,
    );

    expect(screen.getByText("React พื้นฐาน")).toBeInTheDocument();
    expect(screen.getByText("ยังไม่มีบทเรียนในคอร์สนี้")).toBeInTheDocument();
    expect(container.querySelectorAll('a[href^="/watch/"]')).toHaveLength(0);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("reads an expired enrollment as a plain fact, not an error, and links nowhere", () => {
    const { container } = render(
      <DashboardHero
        view={makeView({ isExpired: true, lessonCount: 0, completedCount: 0, nextUp: null })}
      />,
    );

    expect(screen.getByText("หมดอายุ")).toBeInTheDocument();
    expect(screen.getByText("การเข้าถึงคอร์สนี้หมดอายุแล้ว")).toBeInTheDocument();
    expect(container.querySelectorAll('a[href^="/watch/"]')).toHaveLength(0);
  });

  describe("the per-lesson progress rail", () => {
    it("renders one segment per lesson, filled to completedCount", () => {
      const { container } = render(<DashboardHero view={makeView()} />);

      const rail = screen.getByRole("progressbar");
      expect(rail).toHaveAttribute("aria-valuenow", "3");
      expect(rail).toHaveAttribute("aria-valuemin", "0");
      expect(rail).toHaveAttribute("aria-valuemax", "8");
      expect(rail).toHaveAttribute("aria-label", "3 จาก 8 บทเรียน");

      expect(rail.querySelectorAll("span")).toHaveLength(8);
      expect(container.querySelectorAll("span.bg-primary")).toHaveLength(3);
    });

    // Past ~20 lessons the segments degenerate into sub-pixel slivers, so the
    // rail collapses to one continuous meter rather than shipping a broken
    // comb. The accessible readout is identical either way.
    it("collapses to a single continuous meter for a course with many lessons", () => {
      const view = makeView({ lessonCount: 50, completedCount: 20, percentComplete: 40 });
      render(<DashboardHero view={view} />);

      const rail = screen.getByRole("progressbar");
      expect(rail).toHaveAttribute("aria-valuenow", "20");
      expect(rail).toHaveAttribute("aria-valuemax", "50");
      expect(rail).toHaveAttribute("aria-label", "20 จาก 50 บทเรียน");

      // One fill element, not 50 segments.
      expect(rail.querySelectorAll("span")).toHaveLength(0);
      const fill = rail.firstElementChild as HTMLElement;
      expect(fill.getAttribute("style") ?? "").toContain("width: 40%");
    });

    it("never overfills when completedCount exceeds lessonCount", () => {
      const { container } = render(
        <DashboardHero view={makeView({ lessonCount: 4, completedCount: 9 })} />,
      );

      const rail = screen.getByRole("progressbar");
      expect(rail).toHaveAttribute("aria-valuenow", "4");
      expect(container.querySelectorAll("span.bg-primary")).toHaveLength(4);
    });
  });

  // DESIGN: gradients are banned system-wide. The old hero put copy over a
  // full-bleed photo behind a dark scrim; this direction contains the
  // thumbnail and keeps every string on a real surface.
  it("renders no gradient scrim and no white-on-photo copy, with or without a thumbnail", () => {
    for (const thumbnailUrl of [null, "https://cdn.example.com/thumb.jpg"]) {
      const { container, unmount } = render(<DashboardHero view={makeView({ thumbnailUrl })} />);

      expect(container.querySelector('[class*="bg-gradient"]')).toBeNull();
      expect(container.querySelector('[class*="text-white"]')).toBeNull();

      const title = screen.getByText("State และ Props");
      expect(title.className).toContain("text-foreground");

      unmount();
    }
  });
});
