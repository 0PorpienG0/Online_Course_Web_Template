// @vitest-environment jsdom
//
// T5 — DashboardEmptyState component tests.
//
// Zero-enrollment state for the closed app: no browse/marketing link (access
// is admin-assigned), plus an extra /admin link for staff only.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { DashboardEmptyState } from "./dashboard-empty-state";

describe("DashboardEmptyState", () => {
  it("shows the administrator-assigned copy and no marketing/browse link", () => {
    render(<DashboardEmptyState isStaff={false} />);

    expect(
      screen.getByText(
        "Access to courses is assigned by an administrator. Contact your instructor to get enrolled.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /browse/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /courses/i })).not.toBeInTheDocument();
  });

  it("does not show the /admin link for non-staff", () => {
    render(<DashboardEmptyState isStaff={false} />);

    expect(screen.queryByRole("link", { name: /admin/i })).not.toBeInTheDocument();
  });

  it("shows the /admin link when isStaff is true", () => {
    render(<DashboardEmptyState isStaff={true} />);

    const link = screen.getByRole("link", { name: /admin/i });
    expect(link).toHaveAttribute("href", "/admin");
  });

  it("shows staff-appropriate copy and not the student copy when isStaff is true", () => {
    render(<DashboardEmptyState isStaff={true} />);

    expect(screen.getByText(/manage your courses in the admin area/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/contact your instructor to get enrolled/i),
    ).not.toBeInTheDocument();
  });

  it("shows the student copy and not the staff copy when isStaff is false", () => {
    render(<DashboardEmptyState isStaff={false} />);

    expect(screen.getByText(/contact your instructor to get enrolled/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/manage your courses in the admin area/i),
    ).not.toBeInTheDocument();
  });
});
