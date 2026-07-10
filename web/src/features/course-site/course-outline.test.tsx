// @vitest-environment jsdom
//
// T6 Part A — CourseOutline component tests.
//
// Fixture: 2 chapters.
//   Chapter 1 ("Intro"): completed lesson, in-progress lesson, not-started
//     lesson with a null duration.
//   Chapter 2 ("Advanced"): fully completed (single lesson) — used to assert
//     the chapter-level done-check + "n/m lessons" count.
//
// Collapsed-chapter contract: a collapsed chapter's lesson links are not
// rendered at all (asserted via queryByRole returning null), consistent with
// the `data-open` attribute on the chapter section.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CourseOutline } from "./course-outline";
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
          title: "Completed Lesson",
          order: 0,
          durationSeconds: 720,
          isPreview: false,
          hasVideo: true,
          progress: { positionSeconds: 720, completed: true, updatedAt: new Date("2026-01-01") },
        },
        {
          id: "lesson-2",
          title: "In Progress Lesson",
          order: 1,
          durationSeconds: 300,
          isPreview: true,
          hasVideo: true,
          progress: { positionSeconds: 50, completed: false, updatedAt: new Date("2026-01-02") },
        },
        {
          id: "lesson-3",
          title: "Not Started Lesson",
          order: 2,
          durationSeconds: null,
          isPreview: false,
          hasVideo: true,
          progress: { positionSeconds: 0, completed: false, updatedAt: null },
        },
      ],
    },
    {
      id: "chapter-2",
      title: "Advanced",
      order: 1,
      lessons: [
        {
          id: "lesson-4",
          title: "Advanced Lesson",
          order: 0,
          durationSeconds: 600,
          isPreview: false,
          hasVideo: true,
          progress: { positionSeconds: 600, completed: true, updatedAt: new Date("2026-01-03") },
        },
      ],
    },
  ],
};

describe("CourseOutline", () => {
  // jsdom does not implement scrollIntoView; stub it globally so mode="watch"
  // renders (which run the follow-current scroll effect on every mount) don't
  // throw in tests that aren't specifically asserting on scroll behavior.
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("opens the first chapter and collapses the rest by default", () => {
    render(<CourseOutline outline={outline} />);

    expect(screen.getByTestId("chapter-chapter-1")).toHaveAttribute("data-open", "true");
    expect(screen.getByTestId("chapter-chapter-2")).toHaveAttribute("data-open", "false");

    expect(screen.getByRole("link", { name: /Completed Lesson/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Advanced Lesson/ })).not.toBeInTheDocument();
  });

  it("expands chapter 2 when its toggle is clicked", async () => {
    const user = userEvent.setup();
    render(<CourseOutline outline={outline} />);

    await user.click(screen.getByTestId("chapter-toggle-chapter-2"));

    expect(screen.getByTestId("chapter-chapter-2")).toHaveAttribute("data-open", "true");
    expect(screen.getByRole("link", { name: /Advanced Lesson/ })).toBeInTheDocument();
  });

  it("renders each visible lesson row as a link to /watch/{lessonId}", () => {
    render(<CourseOutline outline={outline} />);

    expect(screen.getByRole("link", { name: /Completed Lesson/ })).toHaveAttribute(
      "href",
      "/watch/lesson-1",
    );
    expect(screen.getByRole("link", { name: /In Progress Lesson/ })).toHaveAttribute(
      "href",
      "/watch/lesson-2",
    );
    expect(screen.getByRole("link", { name: /Not Started Lesson/ })).toHaveAttribute(
      "href",
      "/watch/lesson-3",
    );
  });

  it("flips the action label per lesson progress state", () => {
    render(<CourseOutline outline={outline} />);

    const completedRow = screen.getByRole("link", { name: /Completed Lesson/ });
    expect(within(completedRow).getByText("Rewatch")).toBeInTheDocument();

    const inProgressRow = screen.getByRole("link", { name: /In Progress Lesson/ });
    expect(within(inProgressRow).getByText("Resume")).toBeInTheDocument();

    const notStartedRow = screen.getByRole("link", { name: /Not Started Lesson/ });
    expect(within(notStartedRow).getByText("Start")).toBeInTheDocument();
  });

  it("never renders '0 min' and formats known durations", () => {
    render(<CourseOutline outline={outline} />);

    const notStartedRow = screen.getByRole("link", { name: /Not Started Lesson/ });
    expect(within(notStartedRow).queryByText(/min/)).not.toBeInTheDocument();

    const completedRow = screen.getByRole("link", { name: /Completed Lesson/ });
    expect(within(completedRow).getByText("12 min")).toBeInTheDocument();
  });

  it("shows a preview badge on preview lessons only", () => {
    render(<CourseOutline outline={outline} />);

    const previewRow = screen.getByRole("link", { name: /In Progress Lesson/ });
    expect(within(previewRow).getByText("Preview")).toBeInTheDocument();

    const nonPreviewRow = screen.getByRole("link", { name: /Completed Lesson/ });
    expect(within(nonPreviewRow).queryByText("Preview")).not.toBeInTheDocument();
  });

  it("shows the done-check and correct n/m count on a fully-completed chapter", async () => {
    const user = userEvent.setup();
    render(<CourseOutline outline={outline} />);

    const chapter2 = screen.getByTestId("chapter-chapter-2");
    expect(within(chapter2).getByText("1/1 lessons")).toBeInTheDocument();
    expect(within(chapter2).getByTestId("chapter-done-chapter-2")).toBeInTheDocument();

    const chapter1 = screen.getByTestId("chapter-chapter-1");
    expect(within(chapter1).getByText("1/3 lessons")).toBeInTheDocument();
    expect(within(chapter1).queryByTestId("chapter-done-chapter-1")).not.toBeInTheDocument();

    // Sanity: interacting doesn't change the counts.
    await user.click(screen.getByTestId("chapter-toggle-chapter-2"));
    expect(within(chapter2).getByText("1/1 lessons")).toBeInTheDocument();
  });

  describe("currentLessonId (watch mode now-playing row)", () => {
    it("marks the current lesson as now-playing and leaves other rows untouched", () => {
      render(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-2" />);

      const currentRow = screen.getByRole("link", { name: /In Progress Lesson/ });
      expect(currentRow).toHaveAttribute("aria-current", "page");
      expect(within(currentRow).getByText("Now playing")).toBeInTheDocument();
      expect(within(currentRow).queryByText("Resume")).not.toBeInTheDocument();
      expect(within(currentRow).queryByText("Start")).not.toBeInTheDocument();
      expect(within(currentRow).queryByText("Rewatch")).not.toBeInTheDocument();

      const completedRow = screen.getByRole("link", { name: /Completed Lesson/ });
      expect(completedRow).not.toHaveAttribute("aria-current");
      expect(within(completedRow).getByText("Rewatch")).toBeInTheDocument();

      const notStartedRow = screen.getByRole("link", { name: /Not Started Lesson/ });
      expect(notStartedRow).not.toHaveAttribute("aria-current");
      expect(within(notStartedRow).getByText("Start")).toBeInTheDocument();
    });

    it("auto-opens the chapter containing the current lesson", () => {
      render(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-4" />);

      expect(screen.getByTestId("chapter-chapter-2")).toHaveAttribute("data-open", "true");
      expect(screen.getByTestId("chapter-chapter-1")).toHaveAttribute("data-open", "false");

      const currentRow = screen.getByRole("link", { name: /Advanced Lesson/ });
      expect(currentRow).toHaveAttribute("aria-current", "page");
      expect(within(currentRow).getByText("Now playing")).toBeInTheDocument();
    });

    it("marks no row now-playing when currentLessonId is null", () => {
      render(<CourseOutline outline={outline} mode="watch" currentLessonId={null} />);

      expect(screen.getByTestId("chapter-chapter-1")).toHaveAttribute("data-open", "true");
      expect(screen.queryByText("Now playing")).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { current: "page" })).not.toBeInTheDocument();
    });

    it("marks no row now-playing when currentLessonId does not exist in the outline", () => {
      render(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-does-not-exist" />);

      expect(screen.getByTestId("chapter-chapter-1")).toHaveAttribute("data-open", "true");
      expect(screen.queryByText("Now playing")).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { current: "page" })).not.toBeInTheDocument();
    });

    it("regression: detail mode renders action labels as before, no aria-current", () => {
      render(<CourseOutline outline={outline} />);

      const completedRow = screen.getByRole("link", { name: /Completed Lesson/ });
      expect(within(completedRow).getByText("Rewatch")).toBeInTheDocument();
      expect(completedRow).not.toHaveAttribute("aria-current");
      expect(screen.queryByText("Now playing")).not.toBeInTheDocument();
    });
  });

  describe("hasVideo (T6 — title-only lesson not yet recorded)", () => {
    it("shows a 'coming soon' marker and hides the action label when hasVideo is false", () => {
      const notRecordedOutline: CourseOutlineData = {
        ...outline,
        chapters: [
          {
            ...outline.chapters[0],
            lessons: [
              { ...outline.chapters[0].lessons[0], hasVideo: false },
            ],
          },
        ],
      };

      render(<CourseOutline outline={notRecordedOutline} />);

      const row = screen.getByRole("link", { name: /Completed Lesson/ });
      expect(within(row).getByText("Coming soon")).toBeInTheDocument();
      expect(within(row).getByText("Not recorded yet")).toBeInTheDocument();
      expect(within(row).queryByText("Rewatch")).not.toBeInTheDocument();
    });

    it("shows no marker and the normal action label when hasVideo is true (unchanged)", () => {
      render(<CourseOutline outline={outline} />);

      const row = screen.getByRole("link", { name: /Completed Lesson/ });
      expect(within(row).queryByText("Coming soon")).not.toBeInTheDocument();
      expect(within(row).queryByText("Not recorded yet")).not.toBeInTheDocument();
      expect(within(row).getByText("Rewatch")).toBeInTheDocument();
    });
  });

  // M6 — long truncated titles need a native tooltip (title=) so the full text
  // is still discoverable on hover/long-press.
  describe("title= tooltip on truncated titles (M6)", () => {
    it("sets title= on the lesson title span equal to the lesson's full title", () => {
      render(<CourseOutline outline={outline} />);

      const row = screen.getByRole("link", { name: /Completed Lesson/ });
      const titleSpan = within(row).getByText("Completed Lesson");
      expect(titleSpan).toHaveAttribute("title", "Completed Lesson");
    });

    it("sets title= on the chapter title span equal to the chapter's full title", () => {
      render(<CourseOutline outline={outline} />);

      const chapter1 = screen.getByTestId("chapter-chapter-1");
      const titleSpan = within(chapter1).getByText("Intro");
      expect(titleSpan).toHaveAttribute("title", "Intro");
    });
  });

  // T6 — onSelectLesson: in-place lesson switching in watch mode.
  describe("onSelectLesson (T6 — in-place switching, watch mode)", () => {
    it("calls onSelectLesson and prevents navigation on a plain left-click", async () => {
      const user = userEvent.setup();
      const onSelectLesson = vi.fn();
      render(
        <CourseOutline
          outline={outline}
          mode="watch"
          currentLessonId="lesson-1"
          onSelectLesson={onSelectLesson}
        />,
      );

      const row = screen.getByRole("link", { name: /In Progress Lesson/ });
      expect(row).toHaveAttribute("href", "/watch/lesson-2");

      await user.click(row);

      expect(onSelectLesson).toHaveBeenCalledExactlyOnceWith("lesson-2");
    });

    it("does not call onSelectLesson on a modifier-click (meta), letting it fall through to href", () => {
      const onSelectLesson = vi.fn();
      render(
        <CourseOutline
          outline={outline}
          mode="watch"
          currentLessonId="lesson-1"
          onSelectLesson={onSelectLesson}
        />,
      );

      const row = screen.getByRole("link", { name: /In Progress Lesson/ });
      const event = fireEvent.click(row, { metaKey: true });

      expect(onSelectLesson).not.toHaveBeenCalled();
      // fireEvent.click returns false when preventDefault() was called and
      // the event was cancelable; true means the default (navigation) ran.
      expect(event).toBe(true);
      expect(row).toHaveAttribute("href", "/watch/lesson-2");
    });
  });

  // T6 — detail mode must stay behavior-identical: no onSelectLesson prop is
  // ever passed by course-home, so rows keep rendering as plain next/link
  // Links and clicking must not throw.
  describe("detail mode (T6 regression — onSelectLesson absent)", () => {
    it("renders rows as links to /watch/{lessonId} and a click does not throw", () => {
      render(<CourseOutline outline={outline} />);

      const row = screen.getByRole("link", { name: /Completed Lesson/ });
      expect(row).toHaveAttribute("href", "/watch/lesson-1");
      expect(() => fireEvent.click(row)).not.toThrow();
    });
  });

  // T6 — follow-current: accordion + scroll follow `currentLessonId` in
  // watch mode via a render-phase re-seed (React "adjust state during
  // render" pattern), not an effect.
  describe("follow-current (T6 — accordion + scroll follow currentLessonId)", () => {
    it("re-opens the chapter containing the new current lesson and collapses the old one on rerender", () => {
      const { rerender } = render(
        <CourseOutline outline={outline} mode="watch" currentLessonId="lesson-1" />,
      );

      expect(screen.getByTestId("chapter-chapter-1")).toHaveAttribute("data-open", "true");
      expect(screen.getByTestId("chapter-chapter-2")).toHaveAttribute("data-open", "false");

      rerender(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-4" />);

      expect(screen.getByTestId("chapter-chapter-2")).toHaveAttribute("data-open", "true");
      expect(screen.getByTestId("chapter-chapter-1")).toHaveAttribute("data-open", "false");
      expect(screen.getByRole("link", { name: /Advanced Lesson/ })).toBeInTheDocument();
    });

    it("scrolls the current lesson row into view when currentLessonId changes", () => {
      const { rerender } = render(
        <CourseOutline outline={outline} mode="watch" currentLessonId="lesson-1" />,
      );

      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
      vi.mocked(Element.prototype.scrollIntoView).mockClear();

      rerender(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-4" />);

      expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    });

    it("does not re-seed the open chapter in detail mode (inert)", async () => {
      const user = userEvent.setup();
      const { rerender } = render(<CourseOutline outline={outline} />);

      // Manually open chapter 2 to simulate user interaction, then rerender
      // with an (ignored, since mode="detail") currentLessonId change.
      await user.click(screen.getByTestId("chapter-toggle-chapter-2"));
      expect(screen.getByTestId("chapter-chapter-2")).toHaveAttribute("data-open", "true");

      rerender(<CourseOutline outline={outline} currentLessonId="lesson-1" />);

      expect(screen.getByTestId("chapter-chapter-2")).toHaveAttribute("data-open", "true");
    });
  });
});
