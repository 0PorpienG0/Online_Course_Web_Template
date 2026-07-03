// @vitest-environment jsdom
//
// T5 — StatStrip component tests.
//
// A light, chart-free readout of three DashboardStats counters: courses in
// progress, courses completed, lessons completed.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatStrip } from "./stat-strip";

describe("StatStrip", () => {
  it("shows the three numeric stats from the given DashboardStats", () => {
    render(
      <StatStrip coursesInProgress={2} coursesCompleted={1} lessonsCompleted={17} />,
    );

    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("17")).toBeInTheDocument();
    expect(screen.getByText(/courses in progress/i)).toBeInTheDocument();
    expect(screen.getByText(/courses completed/i)).toBeInTheDocument();
    expect(screen.getByText(/lessons completed/i)).toBeInTheDocument();
  });

  it("renders zeros without erroring", () => {
    render(
      <StatStrip coursesInProgress={0} coursesCompleted={0} lessonsCompleted={0} />,
    );

    expect(screen.getAllByText("0")).toHaveLength(3);
  });
});
