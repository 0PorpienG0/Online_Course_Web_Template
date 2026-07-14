// @vitest-environment jsdom
//
// T6 — CourseCard component tests.
//
// Post-pivot: CourseCard only serves ENROLLED surfaces (dashboard grid + "My
// Courses"), so the price tag is gone and an optional progress bar takes its
// place. Covers: base link/title rendering, the progress bar + label at a
// partial value, the "no lessons yet" affordance when total is 0, the
// no-progress-prop case (no bar at all), and a hard assertion that no baht
// sign ever renders.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CourseCard } from "./course-card";
import type { CourseCardData } from "./course-card";

const baseCourse: CourseCardData = {
  slug: "test-course",
  title: "Test Course",
  description: "A course about testing.",
  thumbnailUrl: null,
};

describe("CourseCard", () => {
  it("renders the title and links to /courses/<slug>", () => {
    render(<CourseCard course={baseCourse} />);

    const title = screen.getByText("Test Course");
    expect(title).toBeInTheDocument();
    expect(title.tagName).toBe("H3");
    expect(title.className).toContain("line-clamp-2");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/courses/test-course");
  });

  it("shows a progress bar and label when progress is present", () => {
    const course: CourseCardData = {
      ...baseCourse,
      progress: { completedCount: 3, total: 8 },
    };
    render(<CourseCard course={course} />);

    expect(screen.getByText("3 / 8 lessons")).toBeInTheDocument();

    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "3");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "8");

    const fill = bar.firstElementChild as HTMLElement;
    const width = parseFloat((fill.getAttribute("style") ?? "").replace(/[^0-9.]/g, ""));
    expect(width).toBeGreaterThanOrEqual(37);
    expect(width).toBeLessThanOrEqual(38);
  });

  it("shows a 'no lessons yet' affordance instead of a bar when total is 0", () => {
    const course: CourseCardData = {
      ...baseCourse,
      progress: { completedCount: 0, total: 0 },
    };
    render(<CourseCard course={course} />);

    expect(screen.getByText(/no lessons yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("renders no progress UI when progress is absent", () => {
    render(<CourseCard course={baseCourse} />);

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText(/lessons/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/no lessons yet/i)).not.toBeInTheDocument();
  });

  it("renders an Expired badge and hides the progress bar for an expired course", () => {
    const course: CourseCardData = {
      ...baseCourse,
      progress: { completedCount: 3, total: 8 },
      isExpired: true,
    };
    render(<CourseCard course={course} />);

    expect(screen.getByText("Expired")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("3 / 8 lessons")).not.toBeInTheDocument();
  });

  it("keeps an expired card as a full link to the course detail page", () => {
    const course: CourseCardData = { ...baseCourse, isExpired: true };
    render(<CourseCard course={course} />);

    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "/courses/test-course",
    );
  });

  it("does not show an Expired badge or dimming for a non-expired course", () => {
    const course: CourseCardData = {
      ...baseCourse,
      progress: { completedCount: 3, total: 8 },
      isExpired: false,
    };
    render(<CourseCard course={course} />);

    expect(screen.queryByText("Expired")).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("never renders a price tag, even with progress and other fields set", () => {
    const course: CourseCardData = {
      slug: "priced-course",
      title: "Priced Course",
      description: "Should never show a price.",
      thumbnailUrl: null,
      progress: { completedCount: 1, total: 4 },
    };
    render(<CourseCard course={course} />);

    expect(screen.queryByText(/฿/)).not.toBeInTheDocument();
  });

  // DESIGN "Media & Placeholders": no-thumbnail = flat surface-2 tile + the
  // course initial in muted. No gradient, no white text, no drop-shadow.
  it("renders a flat surface-2 placeholder with a muted initial when there is no thumbnail", () => {
    render(<CourseCard course={baseCourse} />);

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
    const course: CourseCardData = {
      ...baseCourse,
      thumbnailUrl: "https://cdn.example.com/thumb.jpg",
    };
    render(<CourseCard course={course} />);

    expect(screen.queryByText("T", { selector: "span[aria-hidden]" })).not.toBeInTheDocument();
  });
});
