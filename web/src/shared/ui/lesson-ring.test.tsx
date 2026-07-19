// @vitest-environment jsdom
//
// LessonRing — promoted from `course-home-outline.tsx` (Phase 5 redesign,
// decision 4) to `shared/ui`. These tests pin its a11y contract (role,
// aria-valuenow/min/max) and that the drawn arc reflects `value`.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { LessonRing } from "./lesson-ring";

describe("LessonRing", () => {
  it("renders a progressbar with the given value", () => {
    render(<LessonRing value={40} />);

    const ring = screen.getByRole("progressbar");
    expect(ring).toHaveAttribute("aria-valuenow", "40");
    expect(ring).toHaveAttribute("aria-valuemin", "0");
    expect(ring).toHaveAttribute("aria-valuemax", "100");
  });

  it("draws a full arc (zero dash-offset) at value=100", () => {
    render(<LessonRing value={100} />);

    const ring = screen.getByRole("progressbar");
    const progressCircle = ring.querySelectorAll("circle")[1];
    expect(progressCircle).toHaveAttribute("stroke-dashoffset", "0");
  });

  it("draws an empty arc (full dash-offset) at value=0", () => {
    render(<LessonRing value={0} />);

    const ring = screen.getByRole("progressbar");
    const progressCircle = ring.querySelectorAll("circle")[1];
    const circumference = 2 * Math.PI * 9;
    expect(progressCircle).toHaveAttribute("stroke-dashoffset", String(circumference));
  });
});
