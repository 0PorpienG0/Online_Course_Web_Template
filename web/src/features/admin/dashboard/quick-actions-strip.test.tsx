// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { AdminSurface } from "../admin-surfaces";
import { ADMIN_COPY } from "./admin-copy";
import { QuickActionsStrip } from "./quick-actions-strip";

const SURFACES: AdminSurface[] = [
  {
    label: "Courses",
    href: "/admin/courses",
    description: "Create and manage courses.",
    action: "createCourse",
  },
  {
    label: "Enroll",
    href: "/admin/enroll",
    description: "Grant learners access.",
    action: "enroll",
  },
  {
    label: "Leases",
    href: "/admin/leases",
    description: "View active playback sessions.",
    action: "forceRelease",
  },
];

describe("QuickActionsStrip", () => {
  it("renders one link per surface with its Thai label and href", () => {
    render(<QuickActionsStrip surfaces={SURFACES} />);

    const courses = screen.getByRole("link", {
      name: ADMIN_COPY.actions.createCourse,
    });
    expect(courses).toHaveAttribute("href", "/admin/courses");

    const enroll = screen.getByRole("link", {
      name: ADMIN_COPY.actions.enroll,
    });
    expect(enroll).toHaveAttribute("href", "/admin/enroll");

    const leases = screen.getByRole("link", {
      name: ADMIN_COPY.actions.forceRelease,
    });
    expect(leases).toHaveAttribute("href", "/admin/leases");
  });

  it("renders only the surfaces it is given (role scoping happens upstream)", () => {
    render(<QuickActionsStrip surfaces={SURFACES.slice(0, 1)} />);

    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(
      screen.queryByRole("link", { name: ADMIN_COPY.actions.enroll }),
    ).not.toBeInTheDocument();
  });

  it("marks icons as decorative (aria-hidden)", () => {
    const { container } = render(<QuickActionsStrip surfaces={SURFACES} />);

    const icons = container.querySelectorAll("svg");
    expect(icons.length).toBe(SURFACES.length);
    for (const icon of icons) {
      expect(icon).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("renders nothing for an empty surface list", () => {
    const { container } = render(<QuickActionsStrip surfaces={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
