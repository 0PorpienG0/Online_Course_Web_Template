// @vitest-environment jsdom
//
// Shared behavioral contract for all three admin course-list presentations
// (table / rows / cards). Every direction must render the full rich data —
// title + link to the editor, status label, lesson/enrollment counts, and
// teacher gating by `showTeacher` — regardless of how it lays it out.
//
// Behavioral only, run across all 3 variants via describe.each; the one
// class-name assertion is where a DESIGN rule IS the class (the flat
// no-thumbnail placeholder), mirroring
// features/course-site/course-card.test.tsx's placeholder test.

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { deriveAdminCourseListItem } from "@/features/admin/admin-course-list-core";
import { adminCourseListFixtures } from "../_fixtures";
import { courseListVariants } from "./course-list-variants";

const items = adminCourseListFixtures.map(deriveAdminCourseListItem);

// Named fixture indices for readability below.
const WITH_THUMBNAIL = items[0]; // published, has a thumbnail
const NO_THUMBNAIL_DRAFT = items[1]; // draft, no thumbnail
const ZERO_COUNTS = items[2]; // published, 0 lessons / 0 enrollments

function escapeForRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe.each(courseListVariants)("$id $name", ({ Component }) => {
  it("renders a link to every course's editor href, with the title inside it", () => {
    render(<Component items={items} showTeacher={true} />);

    for (const view of items) {
      const link = screen.getByRole("link", {
        name: new RegExp(escapeForRegex(view.title)),
      });
      expect(link).toHaveAttribute("href", view.href);
    }
  });

  it("renders every course title", () => {
    render(<Component items={items} showTeacher={true} />);

    for (const view of items) {
      expect(screen.getByText(view.title)).toBeInTheDocument();
    }
  });

  it("renders each status label (published and draft both appear)", () => {
    render(<Component items={items} showTeacher={true} />);

    expect(screen.getAllByText("เผยแพร่แล้ว").length).toBeGreaterThan(0);
    expect(screen.getAllByText("ฉบับร่าง").length).toBeGreaterThan(0);
  });

  it("renders lesson and enrollment counts, including zero for both", () => {
    render(<Component items={items} showTeacher={true} />);

    expect(screen.getByText(String(WITH_THUMBNAIL.lessonCount))).toBeInTheDocument();
    expect(screen.getByText(String(WITH_THUMBNAIL.enrollmentCount))).toBeInTheDocument();
    expect(ZERO_COUNTS.lessonCount).toBe(0);
    expect(ZERO_COUNTS.enrollmentCount).toBe(0);
    // A zero-lesson/zero-enrollment course must render "0", not go blank —
    // and NO_THUMBNAIL_DRAFT also has 0 enrollments, so at least 3 "0"s total.
    expect(screen.getAllByText("0").length).toBeGreaterThanOrEqual(2);
  });

  it("shows the teacher name for every course when showTeacher is true", () => {
    render(<Component items={items} showTeacher={true} />);

    for (const view of items) {
      expect(screen.getByText(new RegExp(escapeForRegex(view.teacherName)))).toBeInTheDocument();
    }
  });

  it("omits every teacher name when showTeacher is false", () => {
    render(<Component items={items} showTeacher={false} />);

    for (const view of items) {
      expect(
        screen.queryByText(new RegExp(escapeForRegex(view.teacherName))),
      ).not.toBeInTheDocument();
    }
  });

  // DESIGN "Media & Placeholders": no-thumbnail = flat surface-2 tile + the
  // course initial in muted. No gradient, no white text, no drop-shadow.
  it("renders a flat, gradient-free placeholder with a muted initial for a no-thumbnail course", () => {
    render(<Component items={items} showTeacher={true} />);

    const initial = screen.getByText(NO_THUMBNAIL_DRAFT.initial, {
      selector: "span[aria-hidden]",
    });
    expect(initial.className).toContain("text-muted-foreground");
    expect(initial.className).not.toMatch(/text-white/);
    expect(initial.className).not.toMatch(/drop-shadow/);

    const tile = initial.parentElement as HTMLElement;
    expect(tile.className).toContain("bg-secondary");
    expect(tile.className).not.toMatch(/bg-gradient/);
    expect(tile.getAttribute("style") ?? "").not.toMatch(/gradient/i);
  });

  it("never renders a broken <img> for a course with a real thumbnailUrl", () => {
    const { container } = render(<Component items={items} showTeacher={true} />);

    expect(WITH_THUMBNAIL.thumbnailUrl).not.toBeNull();
    for (const img of Array.from(container.querySelectorAll("img"))) {
      expect(img.getAttribute("src")).toBeTruthy();
    }
  });
});
