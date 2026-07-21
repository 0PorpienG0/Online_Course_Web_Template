// @vitest-environment jsdom
//
// ActivityFeed — the recent-activity lane (decisions 2d, F1a, F2a). A quiet,
// server-rendered SNAPSHOT of "what happened": actor + Thai verb + object +
// relative time. No polling, no client hooks. Rows are not links (feed events
// have no per-event page).

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ActivityFeed } from "./activity-feed";
import { formatThaiRelative } from "./relative-time";
import { ADMIN_COPY } from "./admin-copy";
import type { ActivityEntry } from "./types";

afterEach(() => {
  cleanup();
});

const now = new Date("2026-07-17T12:00:00.000Z");

const entries: ActivityEntry[] = [
  {
    id: "enrolled:1",
    kind: "enrolled",
    actorName: "สมชาย ใจดี",
    objectTitle: "คอร์สฟิสิกส์",
    at: new Date("2026-07-17T11:55:00.000Z"), // 5 minutes ago
  },
  {
    id: "completed_lesson:2",
    kind: "completed_lesson",
    actorName: "สมหญิง รักเรียน",
    objectTitle: "บทที่ 3: การแนะนำตัว",
    at: new Date("2026-07-17T10:00:00.000Z"), // 2 hours ago
  },
];

describe("ActivityFeed", () => {
  it("renders the panel title", () => {
    render(<ActivityFeed entries={entries} now={now} />);

    expect(screen.getByText(ADMIN_COPY.panels.activity)).toBeInTheDocument();
  });

  it("renders the enrolled row's actor, Thai verb, and object", () => {
    render(<ActivityFeed entries={entries} now={now} />);

    expect(screen.getByText("สมชาย ใจดี")).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.activity.enrolled)).toBeInTheDocument();
    expect(screen.getByText("คอร์สฟิสิกส์")).toBeInTheDocument();
  });

  it("renders the completed_lesson row's actor, Thai verb, and object", () => {
    render(<ActivityFeed entries={entries} now={now} />);

    expect(screen.getByText("สมหญิง รักเรียน")).toBeInTheDocument();
    expect(screen.getByText(ADMIN_COPY.activity.completedLesson)).toBeInTheDocument();
    expect(screen.getByText("บทที่ 3: การแนะนำตัว")).toBeInTheDocument();
  });

  it("renders the correct relative time for each row via formatThaiRelative", () => {
    render(<ActivityFeed entries={entries} now={now} />);

    const firstExpected = formatThaiRelative(entries[0].at, now);
    const secondExpected = formatThaiRelative(entries[1].at, now);

    expect(screen.getByText(firstExpected)).toBeInTheDocument();
    expect(screen.getByText(secondExpected)).toBeInTheDocument();
  });

  it("renders rows in the given order", () => {
    render(<ActivityFeed entries={entries} now={now} />);

    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("สมชาย ใจดี");
    expect(rows[1]).toHaveTextContent("สมหญิง รักเรียน");
  });

  it("renders no links — feed events have no per-event page", () => {
    render(<ActivityFeed entries={entries} now={now} />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("renders each row's icon as aria-hidden", () => {
    const { container } = render(<ActivityFeed entries={entries} now={now} />);

    const icons = container.querySelectorAll("li svg[aria-hidden]");
    expect(icons).toHaveLength(2);
  });

  it("renders the EmptyState copy and no rows when entries is empty", () => {
    render(<ActivityFeed entries={[]} now={now} />);

    expect(screen.getByText(ADMIN_COPY.empty.activity.title)).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });
});
