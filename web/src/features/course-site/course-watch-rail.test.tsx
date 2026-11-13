// @vitest-environment jsdom
//
// Sidebar redesign (Phase 5) — CourseWatchRail composite tests.
//
// LOCKED DECISIONS (this round): the mobile-mechanism variant system (v1
// tap-to-expand / v2 BottomSheet / v3 slide-in drawer) is dead. The rail is
// now ONE fixed behavior at every breakpoint: it renders unconditionally in
// the page's own flow — no CSS-hidden mobile/desktop split, no trigger, no
// overlay/portal/scrim of any kind. Width follows the normal document flow
// (matches how CourseOutline already behaves on /courses/[slug]).
//
// This file only tests what's NEW here — that CourseWatchRail renders its
// header+outline composite unconditionally, with no variant prop and no
// mobile-only markup. aria-current / full-row-link / bar-width-from-counts
// are already covered in course-outline.test.tsx and
// outline-progress-header.test.tsx.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CourseWatchRail } from "./course-watch-rail";
import type { CourseOutline as CourseOutlineData } from "@/features/player/outline-core";

const outline: CourseOutlineData = {
  courseId: "course-1",
  slug: "test-course",
  title: "Test Course",
  description: null,
  chapters: [
    {
      id: "chapter-1",
      title: "Intro",
      order: 0,
      lessons: [
        {
          id: "lesson-1",
          title: "First Lesson",
          order: 0,
          durationSeconds: 300,
          isPreview: false,
          hasVideo: true,
          progress: { positionSeconds: 0, completed: true, updatedAt: new Date("2026-01-01") },
        },
        {
          id: "lesson-2",
          title: "Second Lesson",
          order: 1,
          durationSeconds: 300,
          isPreview: false,
          hasVideo: true,
          progress: { positionSeconds: 10, completed: false, updatedAt: new Date("2026-01-02") },
        },
      ],
    },
  ],
};

function renderRail(onSelectLesson = vi.fn()) {
  return render(
    <CourseWatchRail
      outline={outline}
      currentLessonId="lesson-2"
      onSelectLesson={onSelectLesson}
      completedCount={1}
      total={2}
      courseTotal="10 นาที"
    />,
  );
}

beforeEach(() => {
  // jsdom does not implement scrollIntoView; CourseOutline's watch-mode
  // follow-current effect calls it on every mount.
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
});

// ===========================================================================
// Always-present content — no breakpoint gating, no mobile mechanism
// ===========================================================================

describe("CourseWatchRail — always-inline content", () => {
  it("renders the header + outline unconditionally, with the current lesson marked", () => {
    renderRail();

    const rail = screen.getByTestId("rail-outline");
    const currentRow = within(rail).getByRole("link", { name: /Second Lesson/ });
    expect(currentRow).toHaveAttribute("aria-current", "page");
    expect(currentRow).toHaveAttribute("href", "/watch/lesson-2");
    expect(within(rail).getByTestId("outline-progress-bar")).toHaveStyle({ width: "50%" });
  });

  it("renders exactly one copy of the outline (no separate mobile-mechanism markup)", () => {
    renderRail();

    // Only one "Second Lesson" link should exist — the old mobile mechanisms
    // each mounted their own second copy of the outline inside a
    // trigger/panel/drawer/sheet.
    expect(screen.getAllByRole("link", { name: /Second Lesson/ })).toHaveLength(1);
  });

  it("mounts no dialog, no scrim, and no mobile trigger/panel/close markup", () => {
    renderRail();

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByTestId("rail-mobile-trigger")).not.toBeInTheDocument();
    expect(screen.queryByTestId("rail-mobile-panel")).not.toBeInTheDocument();
    expect(screen.queryByTestId("rail-mobile-scrim")).not.toBeInTheDocument();
    expect(screen.queryByTestId("rail-mobile-close")).not.toBeInTheDocument();
    expect(screen.queryByTestId("rail-mobile")).not.toBeInTheDocument();
  });

  it("does not gate the rail behind a `hidden` class at any breakpoint", () => {
    renderRail();

    const rail = screen.getByTestId("rail-outline");
    expect(rail.className).not.toMatch(/\bhidden\b/);
  });

  it("selecting a lesson calls onSelectLesson directly (no sheet/drawer to close first)", async () => {
    const user = userEvent.setup();
    const onSelectLesson = vi.fn();
    renderRail(onSelectLesson);

    const firstLessonRow = screen.getByRole("link", { name: /First Lesson/ });
    await user.click(firstLessonRow);

    expect(onSelectLesson).toHaveBeenCalledExactlyOnceWith("lesson-1");
  });
});
