// @vitest-environment jsdom
//
// T5 — DashboardHero component tests.
//
// The hero is the "continue learning" banner at the top of the dashboard:
// course title, a short progress readout, and a primary Start/Continue
// button linking to /watch/{lessonId}. When the course has no lessons at
// all (action.lessonId === null), it renders a muted "No lessons yet"
// affordance instead of a dead link.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { DashboardHero } from "./dashboard-hero";

describe("DashboardHero", () => {
  it("renders the course title and a Continue button linking to /watch/{lessonId}", () => {
    render(
      <DashboardHero
        course={{ title: "React Fundamentals", slug: "react-fundamentals", thumbnailUrl: null }}
        summary={{ completedCount: 3, total: 8, continueLessonId: "lesson-4" }}
        action={{ lessonId: "lesson-4", label: "Continue" }}
      />,
    );

    const title = screen.getByText("React Fundamentals");
    expect(title).toBeInTheDocument();
    expect(title.tagName).toBe("H2");
    expect(title.className).toContain("line-clamp-2");
    const link = screen.getByRole("link", { name: "Continue" });
    expect(link).toHaveAttribute("href", "/watch/lesson-4");
  });

  it("shows the progress context (n / m lessons)", () => {
    render(
      <DashboardHero
        course={{ title: "React Fundamentals", slug: "react-fundamentals", thumbnailUrl: null }}
        summary={{ completedCount: 3, total: 8, continueLessonId: "lesson-4" }}
        action={{ lessonId: "lesson-4", label: "Continue" }}
      />,
    );

    expect(screen.getByText("3 / 8 lessons")).toBeInTheDocument();
  });

  it("renders a Start label + link when the course has not been started", () => {
    render(
      <DashboardHero
        course={{ title: "New Course", slug: "new-course", thumbnailUrl: null }}
        summary={{ completedCount: 0, total: 5, continueLessonId: null }}
        action={{ lessonId: "lesson-1", label: "Start" }}
      />,
    );

    const link = screen.getByRole("link", { name: "Start" });
    expect(link).toHaveAttribute("href", "/watch/lesson-1");
  });

  it("renders a muted 'No lessons yet' affordance and no link when action.lessonId is null", () => {
    render(
      <DashboardHero
        course={{ title: "Empty Course", slug: "empty-course", thumbnailUrl: null }}
        summary={{ completedCount: 0, total: 0, continueLessonId: null }}
        action={{ lessonId: null, label: "Start" }}
      />,
    );

    expect(screen.getByText("No lessons yet")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Start" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Continue" })).not.toBeInTheDocument();
  });

  // DESIGN "Media & Placeholders" + dashboard-hero task: without a thumbnail
  // this must be a flat surface-2 hero with legible foreground text, NOT a
  // gradient placeholder with a dark scrim meant for a photographic image.
  it("renders a flat surface-2 hero with no dark scrim and legible text when there is no thumbnail", () => {
    const { container } = render(
      <DashboardHero
        course={{ title: "React Fundamentals", slug: "react-fundamentals", thumbnailUrl: null }}
        summary={{ completedCount: 3, total: 8, continueLessonId: "lesson-4" }}
        action={{ lessonId: "lesson-4", label: "Continue" }}
      />,
    );

    const section = container.querySelector("section") as HTMLElement;
    expect(section.className).toContain("bg-secondary");
    expect(container.querySelector(".bg-gradient-to-t")).not.toBeInTheDocument();

    const title = screen.getByText("React Fundamentals");
    expect(title.className).toContain("text-foreground");
    expect(title.className).not.toMatch(/text-white/);
  });

  it("keeps the dark scrim and white text when a thumbnail image is present", () => {
    const { container } = render(
      <DashboardHero
        course={{
          title: "React Fundamentals",
          slug: "react-fundamentals",
          thumbnailUrl: "https://cdn.example.com/thumb.jpg",
        }}
        summary={{ completedCount: 3, total: 8, continueLessonId: "lesson-4" }}
        action={{ lessonId: "lesson-4", label: "Continue" }}
      />,
    );

    expect(container.querySelector(".bg-gradient-to-t")).toBeInTheDocument();
    const title = screen.getByText("React Fundamentals");
    expect(title.className).toContain("text-white");
  });
});
