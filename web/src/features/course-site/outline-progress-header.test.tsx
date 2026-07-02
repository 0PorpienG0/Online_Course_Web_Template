// @vitest-environment jsdom
//
// PR2 / T1 — OutlineProgressHeader component tests.
//
// Pure extraction of the course-detail page's inline progress header
// ("N / M lessons" + thin progress bar). Covers 0%, partial, 100%, and the
// total = 0 divide-by-zero guard.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { OutlineProgressHeader } from "./outline-progress-header";

describe("OutlineProgressHeader", () => {
  it("renders 0% when nothing is completed", () => {
    render(<OutlineProgressHeader completedCount={0} total={5} />);

    expect(screen.getByText("0 / 5 lessons")).toBeInTheDocument();
    expect(screen.getByTestId("outline-progress-bar")).toHaveStyle({ width: "0%" });
  });

  it("renders a rounded partial percentage (2/5 -> 40%)", () => {
    render(<OutlineProgressHeader completedCount={2} total={5} />);

    expect(screen.getByText("2 / 5 lessons")).toBeInTheDocument();
    expect(screen.getByTestId("outline-progress-bar")).toHaveStyle({ width: "40%" });
  });

  it("renders 100% when everything is completed", () => {
    render(<OutlineProgressHeader completedCount={5} total={5} />);

    expect(screen.getByText("5 / 5 lessons")).toBeInTheDocument();
    expect(screen.getByTestId("outline-progress-bar")).toHaveStyle({ width: "100%" });
  });

  it("guards against divide-by-zero when total is 0", () => {
    render(<OutlineProgressHeader completedCount={0} total={0} />);

    expect(screen.getByText("0 / 0 lessons")).toBeInTheDocument();
    const bar = screen.getByTestId("outline-progress-bar");
    expect(bar).toHaveStyle({ width: "0%" });
    expect(bar.getAttribute("style")).not.toContain("NaN");
  });

  it("shows the course total duration when provided", () => {
    render(<OutlineProgressHeader completedCount={1} total={3} courseTotal="45m" />);

    expect(screen.getByText("45m")).toBeInTheDocument();
  });

  it("omits the course total duration when not provided", () => {
    render(<OutlineProgressHeader completedCount={1} total={3} />);

    expect(screen.queryByText(/m$/)).not.toBeInTheDocument();
  });
});
