// @vitest-environment jsdom
//
// CourseCard component tests.
//
// Post-pivot the card only serves ENROLLED surfaces (dashboard grid + "My
// Courses"), so there is no price tag; post-redesign it consumes the
// `DashboardCourseView` view-model and leads with the cover.
//
// Behavioral only — no class-name assertions except where a DESIGN rule IS
// the class (the flat placeholder, which must never become a gradient).
// Covers: link/title, the meta line, progress + percent, the next-up row,
// the zero-lesson and expired affordances, the deliberate absence of the
// description, and the no-thumbnail placeholder.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import type { DashboardCourseView } from "@/features/dashboard/dashboard-course-view";
import { CourseCard } from "./course-card";

function makeView(overrides: Partial<DashboardCourseView> = {}): DashboardCourseView {
  return {
    slug: "test-course",
    title: "Test Course",
    description: "A course about testing.",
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

describe("CourseCard", () => {
  it("renders the title and links to /courses/<slug>", () => {
    render(<CourseCard view={makeView()} />);

    const title = screen.getByText("Test Course");
    expect(title).toBeInTheDocument();
    expect(title.tagName).toBe("H3");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/courses/test-course");
  });

  it("renders the chapter/lesson/duration meta line", () => {
    render(<CourseCard view={makeView()} />);

    expect(screen.getByText("3 บท")).toBeInTheDocument();
    expect(screen.getByText("8 บทเรียน")).toBeInTheDocument();
    expect(screen.getByText("3 ชม. 20 นาที")).toBeInTheDocument();
  });

  it("omits the duration from the meta line when it is unknown", () => {
    render(<CourseCard view={makeView({ totalDurationLabel: null })} />);

    expect(screen.getByText("8 บทเรียน")).toBeInTheDocument();
    expect(screen.queryByText(/ชม\./)).not.toBeInTheDocument();
  });

  it("shows the progress meter, the done/total count and the percent", () => {
    render(<CourseCard view={makeView()} />);

    expect(screen.getByText("3/8 บทเรียน")).toBeInTheDocument();
    expect(screen.getByText("38%")).toBeInTheDocument();

    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "38");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");

    const fill = bar.firstElementChild as HTMLElement;
    expect(fill.getAttribute("style") ?? "").toContain("width: 38%");
  });

  it("renders the next-up label and lesson title", () => {
    render(<CourseCard view={makeView()} />);

    expect(screen.getByText("Continue")).toBeInTheDocument();
    expect(screen.getByText(/State และ Props/)).toBeInTheDocument();
  });

  // The picked direction leads with the cover; a blurb under every title
  // turned the grid into a wall of prose. The field stays in the view-model
  // for other surfaces, so this guards the card specifically.
  it("never renders the description, even though the view carries one", () => {
    const { container } = render(<CourseCard view={makeView()} />);

    expect(container.textContent ?? "").not.toContain("A course about testing.");
  });

  it("shows a 'no lessons' note instead of a meter for a zero-lesson course", () => {
    render(
      <CourseCard
        view={makeView({ lessonCount: 0, completedCount: 0, percentComplete: 0, nextUp: null }) }
      />,
    );

    expect(screen.getByText("ยังไม่มีบทเรียน")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  // An expired enrollment keeps its structural facts but must never imply
  // "you were this far along".
  it("drops every progress affordance and shows an expiry badge when expired", () => {
    render(<CourseCard view={makeView({ isExpired: true, nextUp: null })} />);

    expect(screen.getByText("หมดอายุ")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("3/8 บทเรียน")).not.toBeInTheDocument();
    expect(screen.queryByText("38%")).not.toBeInTheDocument();

    // ...but the structural facts survive.
    expect(screen.getByText("3 บท")).toBeInTheDocument();
    expect(screen.getByText("8 บทเรียน")).toBeInTheDocument();
  });

  it("keeps an expired card as a full link to the course page (the renew flow)", () => {
    render(<CourseCard view={makeView({ isExpired: true, nextUp: null })} />);

    expect(screen.getByRole("link")).toHaveAttribute("href", "/courses/test-course");
  });

  it("does not show an expiry badge for a live course", () => {
    render(<CourseCard view={makeView()} />);

    expect(screen.queryByText("หมดอายุ")).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("never renders a price tag", () => {
    const { container } = render(<CourseCard view={makeView()} />);

    expect(container.textContent ?? "").not.toMatch(/฿/);
  });

  // DESIGN "Media & Placeholders": no-thumbnail = flat surface-2 tile + the
  // course initial in muted. No gradient, no white text, no drop-shadow.
  it("renders a flat surface-2 placeholder with a muted initial when there is no thumbnail", () => {
    render(<CourseCard view={makeView()} />);

    const initial = screen.getByText("T", { selector: "span[aria-hidden]" });
    expect(initial.className).toContain("text-muted-foreground");
    expect(initial.className).not.toMatch(/text-white/);
    expect(initial.className).not.toMatch(/drop-shadow/);

    const imageArea = initial.parentElement as HTMLElement;
    expect(imageArea.className).toContain("bg-secondary");
    expect(imageArea.className).not.toMatch(/bg-gradient/);
    expect(imageArea.getAttribute("style") ?? "").not.toMatch(/gradient/i);
  });

  it("does not render the initial or a placeholder background when a thumbnail is present", () => {
    render(<CourseCard view={makeView({ thumbnailUrl: "https://cdn.example.com/thumb.jpg" })} />);

    expect(screen.queryByText("T", { selector: "span[aria-hidden]" })).not.toBeInTheDocument();
  });
});
