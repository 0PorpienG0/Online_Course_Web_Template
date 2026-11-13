// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import type { HomeCourseCard } from "../home-model";
import { buildActivitySample, heatLevel } from "../home-sample";
import { CoursesLibrary, arrangeCourses, statusOf } from "./courses-library";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function card(slug: string, opts: Partial<HomeCourseCard> = {}): HomeCourseCard {
  return {
    slug,
    title: opts.title ?? `Course ${slug}`,
    thumbnailUrl: null,
    completedCount: 1,
    total: 4,
    pct: 25,
    expired: false,
    finished: false,
    endedOn: null,
    note: "Next: Lesson 2",
    action: { lessonId: `${slug}-l2`, label: "Continue" },
    ...opts,
  };
}

// Most recently watched first, as buildHomeModel returns them.
const CARDS = [
  card("ended", { title: "Alpha ended", expired: true, action: null, pct: 60 }),
  card("b", { title: "Charlie", pct: 40 }),
  card("done", { title: "Bravo", finished: true, pct: 100, action: { lessonId: "d1", label: "Review" } }),
  card("c", { title: "Delta", pct: 10 }),
];

describe("arrangeCourses", () => {
  it("keeps recent order but always puts ended courses last", () => {
    expect(arrangeCourses(CARDS, "all", "recent").map((c) => c.slug)).toEqual(["b", "done", "c", "ended"]);
  });
  it("sorts by name and by progress within the live group", () => {
    expect(arrangeCourses(CARDS, "all", "name").map((c) => c.slug)).toEqual(["done", "b", "c", "ended"]);
    expect(arrangeCourses(CARDS, "all", "progress").map((c) => c.slug)).toEqual(["done", "b", "c", "ended"]);
  });
  it("filters by status", () => {
    expect(arrangeCourses(CARDS, "progress", "recent").map((c) => c.slug)).toEqual(["b", "c"]);
    expect(arrangeCourses(CARDS, "finished", "recent").map((c) => c.slug)).toEqual(["done"]);
    expect(arrangeCourses(CARDS, "ended", "recent").map((c) => c.slug)).toEqual(["ended"]);
    expect(statusOf(CARDS[0])).toBe("ended");
  });
});

describe("CoursesLibrary", () => {
  it("shows counts on the filter and narrows the grid", () => {
    render(<CoursesLibrary cards={CARDS} />);
    const show = screen.getByRole("group", { name: "Show" });
    expect(within(show).getByRole("button", { name: /All\s*4/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(show).getByRole("button", { name: /In progress\s*2/ }));
    const grid = screen.getByTestId("courses-grid");
    expect(within(grid).getAllByRole("article")).toHaveLength(2);
  });

  it("each card opens the course page; its button plays the lesson", () => {
    render(<CoursesLibrary cards={CARDS} />);
    expect(screen.getByRole("link", { name: "Charlie" })).toHaveAttribute("href", "/courses/b");
    expect(screen.getAllByRole("link", { name: /Continue/ })[0]).toHaveAttribute("href", "/watch/b-l2");
  });

  it("switches to the list view", () => {
    render(<CoursesLibrary cards={CARDS} />);
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(screen.getAllByRole("article")[0]).toHaveAttribute("data-view", "list");
  });

  it("says so when a filter is empty", () => {
    render(<CoursesLibrary cards={[CARDS[1]]} />);
    fireEvent.click(screen.getByRole("button", { name: /Ended\s*0/ }));
    expect(screen.getByText("No courses match this filter.")).toBeInTheDocument();
  });
});

describe("buildActivitySample", () => {
  const NOW = new Date("2026-11-13T12:00:00Z"); // Friday in Bangkok
  const s = buildActivitySample(NOW);

  it("is deterministic and ends the week on today", () => {
    expect(buildActivitySample(NOW)).toEqual(s);
    expect(s.week).toHaveLength(7);
    expect(s.week.at(-1)?.label).toBe("Fri");
    expect(s.weekMinutes).toBe(s.week.reduce((a, d) => a + d.minutes, 0));
  });

  it("derives the streak from the trailing study days", () => {
    expect(s.streakDays).toBe(4);
    expect(s.todayMinutes).toBe(s.week.at(-1)?.minutes);
  });

  it("lays the heatmap out as 16 full weeks with today in the last column", () => {
    expect(s.heatmap).toHaveLength(112);
    const today = s.heatmap.findIndex((c) => c.today);
    expect(Math.floor(today / 7)).toBe(15);
    expect(s.heatmap.slice(today + 1).every((c) => c.minutes === null)).toBe(true);
    expect(s.heatmap[today].minutes).toBe(s.todayMinutes);
  });

  it("buckets minutes into five shades", () => {
    expect([0, 5, 20, 40, 60].map(heatLevel)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("courseArt", () => {
  it("reads subject, level, name and subtitle from the title", async () => {
    const { courseArt } = await import("./course-art");
    expect(courseArt("p", "ฟิสิกส์ ม.4 — กลศาสตร์และการเคลื่อนที่")).toMatchObject({
      theme: "phy",
      level: "ม.4",
      name: "ฟิสิกส์ ม.4",
      subtitle: "กลศาสตร์และการเคลื่อนที่",
    });
    expect(courseArt("t", "TGAT อังกฤษ — พิชิตการสื่อสาร")).toMatchObject({ theme: "eng", level: "TGAT" });
    expect(courseArt("x", "ตรรกศาสตร์ ม.4-6")).toMatchObject({ theme: "math", level: "ม.4–6", subtitle: null });
  });
  it("falls back to a stable theme from the slug", async () => {
    const { courseArt } = await import("./course-art");
    expect(courseArt("web-dev", "Web Development").theme).toBe(courseArt("web-dev", "Web Development").theme);
    expect(courseArt("web-dev", "Web Development").level).toBeNull();
  });
});
