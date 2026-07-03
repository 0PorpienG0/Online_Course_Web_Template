// @vitest-environment jsdom
//
// T9 / C2 — NoAccessCard component tests.
//
// Pure extraction of the identical "No access yet" card duplicated across
// watch/[lessonId]/page.tsx and courses/[slug]/page.tsx. Covers the message
// map for each reason and the caller-supplied back link.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { NoAccessCard, NO_ACCESS_MESSAGE } from "./no-access-card";

describe("NoAccessCard", () => {
  it("renders the heading and the 'none' message", () => {
    render(<NoAccessCard reason="none" backHref="/courses" backLabel="Back to courses" />);

    expect(screen.getByText("No access yet")).toBeInTheDocument();
    expect(
      screen.getByText("You don't have access to this course yet."),
    ).toBeInTheDocument();
  });

  it("renders the 'expired' message", () => {
    render(<NoAccessCard reason="expired" backHref="/courses" backLabel="Back to courses" />);

    expect(
      screen.getByText("Your access to this course has expired."),
    ).toBeInTheDocument();
  });

  it("renders the 'capped' message", () => {
    render(<NoAccessCard reason="capped" backHref="/courses" backLabel="Back to courses" />);

    expect(
      screen.getByText("You've used up your watch time for this course."),
    ).toBeInTheDocument();
  });

  it("renders a back link with the given href and label", () => {
    render(
      <NoAccessCard
        reason="none"
        backHref="/courses/test-course"
        backLabel="Back to course"
      />,
    );

    const link = screen.getByRole("link", { name: "Back to course" });
    expect(link).toHaveAttribute("href", "/courses/test-course");
  });

  it("exports NO_ACCESS_MESSAGE with the exact expected strings", () => {
    expect(NO_ACCESS_MESSAGE).toEqual({
      none: "You don't have access to this course yet.",
      expired: "Your access to this course has expired.",
      capped: "You've used up your watch time for this course.",
    });
  });
});
