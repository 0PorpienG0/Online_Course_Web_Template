// @vitest-environment jsdom
//
// StatTileRow — inventory stat tiles (decision 7c: "the number IS the
// content"; decision 4c: "every number is a door"). Each tile is a deep-link
// into the relevant admin surface; the numeric value must render in body
// sans + tabular-nums (DESIGN.md hard rule — never mono).

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatTileRow } from "./stat-tile-row";
import { ADMIN_COPY } from "./admin-copy";
import type { InventoryCounts } from "./types";

const counts: InventoryCounts = {
  students: 42,
  courses: 7,
  activeEnrollments: 128,
};

describe("StatTileRow", () => {
  it("renders all three numeric values", () => {
    render(<StatTileRow counts={counts} />);

    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByText("128")).toBeInTheDocument();
  });

  it("renders all three Thai labels", () => {
    render(<StatTileRow counts={counts} />);

    expect(screen.getByText(ADMIN_COPY.inventory.students)).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.inventory.courses)).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.inventory.activeEnrollments)).toBeInTheDocument();
  });

  it("gives every numeric value the tabular-nums class (never mono)", () => {
    render(<StatTileRow counts={counts} />);

    expect(screen.getByText("42")).toHaveClass("tabular-nums");
    expect(screen.getByText("7")).toHaveClass("tabular-nums");
    expect(screen.getByText("128")).toHaveClass("tabular-nums");
  });

  it("deep-links the students tile to /admin/revoke", () => {
    render(<StatTileRow counts={counts} />);

    const link = screen.getByRole("link", {
      name: new RegExp(`42.*${ADMIN_COPY.inventory.students}|${ADMIN_COPY.inventory.students}.*42`, "s"),
    });
    expect(link).toHaveAttribute("href", "/admin/revoke");
  });

  it("deep-links the courses tile to /admin/courses", () => {
    render(<StatTileRow counts={counts} />);

    const link = screen.getByRole("link", {
      name: new RegExp(`7.*${ADMIN_COPY.inventory.courses}|${ADMIN_COPY.inventory.courses}.*7`, "s"),
    });
    expect(link).toHaveAttribute("href", "/admin/courses");
  });

  it("deep-links the activeEnrollments tile to /admin/enroll", () => {
    render(<StatTileRow counts={counts} />);

    const link = screen.getByRole("link", {
      name: new RegExp(
        `128.*${ADMIN_COPY.inventory.activeEnrollments}|${ADMIN_COPY.inventory.activeEnrollments}.*128`,
        "s",
      ),
    });
    expect(link).toHaveAttribute("href", "/admin/enroll");
  });

  it("renders zeros without erroring", () => {
    render(
      <StatTileRow counts={{ students: 0, courses: 0, activeEnrollments: 0 }} />,
    );

    expect(screen.getAllByText("0")).toHaveLength(3);
  });
});
