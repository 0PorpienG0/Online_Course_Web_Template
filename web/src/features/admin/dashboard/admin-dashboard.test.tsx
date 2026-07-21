// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { AdminSurface } from "../admin-surfaces";
import { ADMIN_COPY } from "./admin-copy";
import type { DashboardSnapshot } from "./types";

// LiveNowList imports the "use server" action, which pulls server-only
// modules — mock the action module so the composition renders in jsdom.
vi.mock("./live-now-action", () => ({
  refreshLiveNowAction: vi.fn().mockResolvedValue([]),
}));

import { AdminDashboard } from "./admin-dashboard";

const NOW = new Date("2026-07-17T12:00:00Z");

const SURFACES: AdminSurface[] = [
  {
    label: "Courses",
    href: "/admin/courses",
    description: "Manage courses.",
    action: "createCourse",
  },
  {
    label: "Leases",
    href: "/admin/leases",
    description: "Active playback sessions.",
    action: "forceRelease",
  },
];

function makeSnapshot(overrides?: Partial<DashboardSnapshot>): DashboardSnapshot {
  return {
    scope: { isAdmin: true, teacherId: null },
    counts: { students: 12, courses: 3, activeEnrollments: 9 },
    attention: [
      {
        id: "draft_course:c1",
        kind: "draft_course",
        title: "คอร์สฟิสิกส์",
        href: "/admin/courses/c1",
      },
    ],
    attentionTotal: 1,
    activity: [
      {
        id: "enrolled:e1",
        kind: "enrolled",
        actorName: "สมชาย",
        objectTitle: "คอร์สฟิสิกส์",
        at: new Date(NOW.getTime() - 60_000),
      },
    ],
    liveNow: [
      { userId: "u1", name: "สมหญิง", lastSeenAt: new Date(NOW.getTime() - 30_000) },
    ],
    ...overrides,
  };
}

describe("AdminDashboard", () => {
  it("renders the Thai title, stat tiles, quick actions, and all three panels", () => {
    render(
      <AdminDashboard snapshot={makeSnapshot()} surfaces={SURFACES} now={NOW} />,
    );

    // Title + panels (the Thai beachhead surface)
    expect(
      screen.getByRole("heading", { name: ADMIN_COPY.dashboardTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.panels.attention)).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.panels.liveNow)).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.panels.activity)).toBeInTheDocument();

    // Stat tiles carry the counts
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();

    // Quick-actions strip renders the given surfaces with Thai labels
    expect(
      screen.getByRole("link", { name: ADMIN_COPY.actions.createCourse }),
    ).toHaveAttribute("href", "/admin/courses");

    // Lane content flows through
    expect(screen.getByText("สมหญิง")).toBeInTheDocument();
    expect(screen.getByText(/สมชาย/)).toBeInTheDocument();
  });

  it("renders designed empty states when every lane is empty (zero-data install)", () => {
    render(
      <AdminDashboard
        snapshot={makeSnapshot({
          counts: { students: 0, courses: 0, activeEnrollments: 0 },
          attention: [],
          attentionTotal: 0,
          activity: [],
          liveNow: [],
        })}
        surfaces={SURFACES}
        now={NOW}
      />,
    );

    expect(screen.getByText(ADMIN_COPY.empty.attention.title)).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.empty.liveNow.title)).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.empty.activity.title)).toBeInTheDocument();
    // The hub stays reachable even with zero data (decision 4c)
    expect(
      screen.getByRole("link", { name: ADMIN_COPY.actions.forceRelease }),
    ).toBeInTheDocument();
  });
});
