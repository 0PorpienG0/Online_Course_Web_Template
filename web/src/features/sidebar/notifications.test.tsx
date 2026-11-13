// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { NotificationsBell, sampleNotifications } from "./notifications";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const COURSES = [
  { slug: "logic", title: "Logic" },
  { slug: "physics", title: "Physics" },
];

describe("sampleNotifications", () => {
  it("builds the sample list around the learner's courses", () => {
    const items = sampleNotifications(COURSES);
    expect(items.map((n) => n.title)).toEqual([
      "New lesson in Physics",
      "Access to Physics has ended",
      "You finished Physics",
    ]);
    expect(items.filter((n) => n.unread)).toHaveLength(2);
  });
  it("still works with no courses", () => {
    expect(sampleNotifications([]).at(-1)?.title).toBe("Welcome to Courses");
  });
});

describe("NotificationsBell", () => {
  it("shows the unread count and clears it on Mark all read", async () => {
    window.localStorage.clear();
    render(<NotificationsBell courses={COURSES} />);
    fireEvent.click(screen.getByRole("button", { name: "Notifications, 2 new" }));
    expect(await screen.findByText("New lesson in Physics")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(window.localStorage.getItem("notifications-read")).toBe("1");
  });
});

describe("StreakChip", () => {
  it("shows the sample day streak", async () => {
    const { StreakChip } = await import("./streak-chip");
    render(<StreakChip />);
    const chip = screen.getByTestId("streak-chip");
    expect(chip).toHaveTextContent("4");
    expect(chip).toHaveAccessibleName("4-day streak, sample data");
  });
});
