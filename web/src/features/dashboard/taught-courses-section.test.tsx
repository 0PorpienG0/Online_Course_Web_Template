// @vitest-environment jsdom
//
// F6 — TaughtCoursesSection component tests.
//
// Compact "Courses you teach" section for the learner dashboard: lists
// courses the viewer owns (including drafts, tagged with a "Draft" pill),
// each linking into the admin course editor. Renders nothing when the
// viewer teaches no courses.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TaughtCoursesSection } from "./taught-courses-section";

describe("TaughtCoursesSection", () => {
  it("renders each course title", () => {
    render(
      <TaughtCoursesSection
        courses={[
          { id: "c1", title: "Intro to Algebra", published: true },
          { id: "c2", title: "Advanced Calculus", published: false },
        ]}
      />,
    );

    expect(screen.getByText("Intro to Algebra")).toBeInTheDocument();
    expect(screen.getByText("Advanced Calculus")).toBeInTheDocument();
  });

  it("links each course to its admin editor route", () => {
    render(
      <TaughtCoursesSection
        courses={[{ id: "c1", title: "Intro to Algebra", published: true }]}
      />,
    );

    const link = screen.getByRole("link", { name: /Intro to Algebra/i });
    expect(link).toHaveAttribute("href", "/admin/courses/c1");
  });

  it("shows a Draft pill for unpublished courses and not for published ones", () => {
    render(
      <TaughtCoursesSection
        courses={[
          { id: "c1", title: "Intro to Algebra", published: true },
          { id: "c2", title: "Advanced Calculus", published: false },
        ]}
      />,
    );

    const publishedItem = screen.getByText("Intro to Algebra").closest("li");
    const draftItem = screen.getByText("Advanced Calculus").closest("li");

    expect(publishedItem).not.toBeNull();
    expect(draftItem).not.toBeNull();
    expect(draftItem?.textContent).toContain("Draft");
    expect(publishedItem?.textContent).not.toContain("Draft");
  });

  it("renders nothing when there are no taught courses", () => {
    const { container } = render(<TaughtCoursesSection courses={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
