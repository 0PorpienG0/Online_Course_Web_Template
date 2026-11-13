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
// Decision 8 (Phase 5 redesign round 2) — the single exclusive
// `openChapterId` accordion is gone. Every chapter is now its own
// independent `shared/ui/section-collapse.tsx` instance: opening one never
// closes another, and any number can be open at once. Because
// SectionCollapse is a CSS grid-rows collapse (content stays mounted,
// visually collapsed to zero height — see its own JSDoc and
// course-tree-editor.test.tsx's "section collapse (V4 row anatomy)" block
// for the established idiom), a chapter's lesson links are ALWAYS present in
// the DOM; "collapsed" is asserted via the trigger's `aria-expanded` and the
// `section-collapse-wrapper`'s grid-rows class, never via link
// presence/absence.
//
// Decision 4 — a per-lesson `LessonRing` (promoted to `shared/ui/`) now
// renders in each lesson row when `deriveWatchedFraction` yields a fraction
// (i.e. an in-progress lesson with a known duration); it is absent for
// completed/not-started lessons, mirroring `course-home-outline.tsx`'s
// existing "null means render nothing" rule. Chapter-level completion stays
// the existing checkmark badge — never converted to a ring.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CourseOutline } from "./course-outline";
import type { CourseOutline as CourseOutlineData } from "@/features/player/outline-core";
import { WATCH_COPY } from "@/features/player/watch-copy";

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
          // 50/300 -> 16.67% -> rounds to 17.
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

/** Trigger-label copy, matching whatever course-outline.tsx builds for
 * SectionCollapse's `triggerLabel`/aria-label. */
function chapterTriggerLabel(title: string): string {
  return `${WATCH_COPY.outline.toggleChapterPrefix} "${title}"`;
}

describe("CourseOutline", () => {
  // jsdom does not implement scrollIntoView; stub it globally so mode="watch"
  // renders (which run the follow-current scroll effect on every mount) don't
  // throw in tests that aren't specifically asserting on scroll behavior.
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("opens the first chapter and collapses the rest by default", () => {
    render(<CourseOutline outline={outline} />);

    expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByLabelText(chapterTriggerLabel("Advanced"))).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    expect(screen.getByRole("link", { name: /Completed Lesson/ })).toBeInTheDocument();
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
    expect(within(completedRow).getByText(WATCH_COPY.outline.actionLabels.rewatch)).toBeInTheDocument();

    const inProgressRow = screen.getByRole("link", { name: /In Progress Lesson/ });
    expect(within(inProgressRow).getByText(WATCH_COPY.outline.actionLabels.resume)).toBeInTheDocument();

    const notStartedRow = screen.getByRole("link", { name: /Not Started Lesson/ });
    expect(within(notStartedRow).getByText(WATCH_COPY.outline.actionLabels.start)).toBeInTheDocument();
  });

  it("never renders '0 นาที' and formats known durations", () => {
    render(<CourseOutline outline={outline} />);

    const notStartedRow = screen.getByRole("link", { name: /Not Started Lesson/ });
    expect(within(notStartedRow).queryByText(/นาที/)).not.toBeInTheDocument();

    const completedRow = screen.getByRole("link", { name: /Completed Lesson/ });
    expect(within(completedRow).getByText("12 นาที")).toBeInTheDocument();
  });

  it("shows a preview badge on preview lessons only", () => {
    render(<CourseOutline outline={outline} />);

    const previewRow = screen.getByRole("link", { name: /In Progress Lesson/ });
    expect(within(previewRow).getByText(WATCH_COPY.outline.badges.preview)).toBeInTheDocument();

    const nonPreviewRow = screen.getByRole("link", { name: /Completed Lesson/ });
    expect(within(nonPreviewRow).queryByText(WATCH_COPY.outline.badges.preview)).not.toBeInTheDocument();
  });

  it("shows the done-check and correct n/m count on a fully-completed chapter", async () => {
    const user = userEvent.setup();
    render(<CourseOutline outline={outline} />);

    const chapter2 = screen.getByTestId("chapter-chapter-2");
    expect(within(chapter2).getByText(`1/1 ${WATCH_COPY.rail.lessonsUnit}`)).toBeInTheDocument();
    expect(within(chapter2).getByTestId("chapter-done-chapter-2")).toBeInTheDocument();

    const chapter1 = screen.getByTestId("chapter-chapter-1");
    expect(within(chapter1).getByText(`1/3 ${WATCH_COPY.rail.lessonsUnit}`)).toBeInTheDocument();
    expect(within(chapter1).queryByTestId("chapter-done-chapter-1")).not.toBeInTheDocument();

    // Sanity: interacting doesn't change the counts.
    await user.click(screen.getByLabelText(chapterTriggerLabel("Advanced")));
    expect(within(chapter2).getByText(`1/1 ${WATCH_COPY.rail.lessonsUnit}`)).toBeInTheDocument();
  });

  describe("currentLessonId (watch mode now-playing row)", () => {
    it("marks the current lesson as now-playing and leaves other rows untouched", () => {
      render(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-2" />);

      const currentRow = screen.getByRole("link", { name: /In Progress Lesson/ });
      expect(currentRow).toHaveAttribute("aria-current", "page");
      expect(within(currentRow).getByText(WATCH_COPY.rail.nowPlaying)).toBeInTheDocument();
      expect(within(currentRow).queryByText(WATCH_COPY.outline.actionLabels.resume)).not.toBeInTheDocument();
      expect(within(currentRow).queryByText(WATCH_COPY.outline.actionLabels.start)).not.toBeInTheDocument();
      expect(within(currentRow).queryByText(WATCH_COPY.outline.actionLabels.rewatch)).not.toBeInTheDocument();

      const completedRow = screen.getByRole("link", { name: /Completed Lesson/ });
      expect(completedRow).not.toHaveAttribute("aria-current");
      expect(within(completedRow).getByText(WATCH_COPY.outline.actionLabels.rewatch)).toBeInTheDocument();

      const notStartedRow = screen.getByRole("link", { name: /Not Started Lesson/ });
      expect(notStartedRow).not.toHaveAttribute("aria-current");
      expect(within(notStartedRow).getByText(WATCH_COPY.outline.actionLabels.start)).toBeInTheDocument();
    });

    it("auto-opens the chapter containing the current lesson", () => {
      render(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-4" />);

      expect(screen.getByLabelText(chapterTriggerLabel("Advanced"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "false",
      );

      const currentRow = screen.getByRole("link", { name: /Advanced Lesson/ });
      expect(currentRow).toHaveAttribute("aria-current", "page");
      expect(within(currentRow).getByText(WATCH_COPY.rail.nowPlaying)).toBeInTheDocument();
    });

    it("marks no row now-playing when currentLessonId is null", () => {
      render(<CourseOutline outline={outline} mode="watch" currentLessonId={null} />);

      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(screen.queryByText(WATCH_COPY.rail.nowPlaying)).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { current: "page" })).not.toBeInTheDocument();
    });

    it("marks no row now-playing when currentLessonId does not exist in the outline", () => {
      render(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-does-not-exist" />);

      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(screen.queryByText(WATCH_COPY.rail.nowPlaying)).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { current: "page" })).not.toBeInTheDocument();
    });

    it("regression: detail mode renders action labels as before, no aria-current", () => {
      render(<CourseOutline outline={outline} />);

      const completedRow = screen.getByRole("link", { name: /Completed Lesson/ });
      expect(within(completedRow).getByText(WATCH_COPY.outline.actionLabels.rewatch)).toBeInTheDocument();
      expect(completedRow).not.toHaveAttribute("aria-current");
      expect(screen.queryByText(WATCH_COPY.rail.nowPlaying)).not.toBeInTheDocument();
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
      expect(within(row).getByText(WATCH_COPY.outline.badges.comingSoon)).toBeInTheDocument();
      expect(within(row).getByText(WATCH_COPY.outline.notRecordedYet)).toBeInTheDocument();
      expect(within(row).queryByText(WATCH_COPY.outline.actionLabels.rewatch)).not.toBeInTheDocument();
    });

    it("shows no marker and the normal action label when hasVideo is true (unchanged)", () => {
      render(<CourseOutline outline={outline} />);

      const row = screen.getByRole("link", { name: /Completed Lesson/ });
      expect(within(row).queryByText(WATCH_COPY.outline.badges.comingSoon)).not.toBeInTheDocument();
      expect(within(row).queryByText(WATCH_COPY.outline.notRecordedYet)).not.toBeInTheDocument();
      expect(within(row).getByText(WATCH_COPY.outline.actionLabels.rewatch)).toBeInTheDocument();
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

  // Decision 8 — independent per-chapter SectionCollapse. Any number of
  // chapters can be open at once; opening/closing one never touches another.
  describe("independent per-chapter collapse (decision 8)", () => {
    it("expanding chapter 2 leaves chapter 1 open — both open simultaneously", async () => {
      const user = userEvent.setup();
      render(<CourseOutline outline={outline} />);

      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );

      await user.click(screen.getByLabelText(chapterTriggerLabel("Advanced")));

      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(screen.getByLabelText(chapterTriggerLabel("Advanced"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    });

    it("collapsing chapter 1 does not affect chapter 2's open state", async () => {
      const user = userEvent.setup();
      render(<CourseOutline outline={outline} />);

      // Open chapter 2 first so both are open, then close chapter 1.
      await user.click(screen.getByLabelText(chapterTriggerLabel("Advanced")));
      await user.click(screen.getByLabelText(chapterTriggerLabel("Intro")));

      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      expect(screen.getByLabelText(chapterTriggerLabel("Advanced"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    });

    it("a collapsed chapter's lesson content stays mounted (grid-rows-[0fr]), not removed", async () => {
      const user = userEvent.setup();
      render(<CourseOutline outline={outline} />);

      await user.click(screen.getByLabelText(chapterTriggerLabel("Intro")));

      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      // Content stays in the DOM (CSS-only collapse) — the link is still
      // findable, unlike the old exclusive-accordion's conditional render.
      expect(screen.getByRole("link", { name: /Completed Lesson/ })).toBeInTheDocument();

      const chapter1 = screen.getByTestId("chapter-chapter-1");
      const wrapper = chapter1.querySelector('[data-testid="section-collapse-wrapper"]');
      expect(wrapper).toHaveClass("grid-rows-[0fr]");
    });
  });

  // T6 — follow-current: watch mode scroll-follows the current lesson via an
  // effect. Decision 8 — the chapter open/close side of "follow current" is
  // now scoped to ONLY force-open the chapter the current lesson just moved
  // into; it must never force-close whatever chapter the learner was
  // previously in (that would resurrect the old exclusive-accordion
  // behavior decision 8 explicitly killed).
  describe("follow-current (T6/decision 8 — chapter open follows currentLessonId)", () => {
    it("opens the chapter the current lesson moves into, without closing the previous one", () => {
      const { rerender } = render(
        <CourseOutline outline={outline} mode="watch" currentLessonId="lesson-1" />,
      );

      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(screen.getByLabelText(chapterTriggerLabel("Advanced"))).toHaveAttribute(
        "aria-expanded",
        "false",
      );

      rerender(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-4" />);

      // The newly-current chapter opens...
      expect(screen.getByLabelText(chapterTriggerLabel("Advanced"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      // ...and the previously-current chapter is left as-is (still open;
      // independent chapters are never force-closed by navigation).
      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(screen.getByRole("link", { name: /Advanced Lesson/ })).toBeInTheDocument();
    });

    it("does not force a chapter back open if the learner manually closed it and stays within it", async () => {
      const user = userEvent.setup();
      const { rerender } = render(
        <CourseOutline outline={outline} mode="watch" currentLessonId="lesson-1" />,
      );

      await user.click(screen.getByLabelText(chapterTriggerLabel("Intro")));
      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "false",
      );

      // Still within chapter 1 (lesson-2) — no chapter transition, so the
      // manual close must be respected, not silently reopened.
      rerender(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-2" />);

      expect(screen.getByLabelText(chapterTriggerLabel("Intro"))).toHaveAttribute(
        "aria-expanded",
        "false",
      );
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
      await user.click(screen.getByLabelText(chapterTriggerLabel("Advanced")));
      expect(screen.getByLabelText(chapterTriggerLabel("Advanced"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );

      rerender(<CourseOutline outline={outline} currentLessonId="lesson-1" />);

      expect(screen.getByLabelText(chapterTriggerLabel("Advanced"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    });
  });

  // Decision 4 — per-lesson LessonRing in the watch rail. Renders only when
  // there's an honest in-progress fraction to draw (mirrors
  // course-home-outline.tsx's lessonMeterValue null-means-skip rule); absent
  // for a completed lesson (checkmark already carries that) and for a
  // never-started lesson (nothing to draw).
  describe("per-lesson LessonRing (decision 4)", () => {
    it("renders a progress ring on an in-progress lesson with the correct rounded percentage", () => {
      render(<CourseOutline outline={outline} />);

      const row = screen.getByRole("link", { name: /In Progress Lesson/ });
      // 50/300 = 16.67% -> rounds to 17.
      expect(within(row).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "17");
    });

    it("renders no ring on a completed lesson", () => {
      render(<CourseOutline outline={outline} />);

      const row = screen.getByRole("link", { name: /Completed Lesson/ });
      expect(within(row).queryByRole("progressbar")).not.toBeInTheDocument();
    });

    it("renders no ring on a never-started lesson", () => {
      render(<CourseOutline outline={outline} />);

      const row = screen.getByRole("link", { name: /Not Started Lesson/ });
      expect(within(row).queryByRole("progressbar")).not.toBeInTheDocument();
    });
  });

  // Sidebar redesign (Phase 5) — LOCKED: the density/accent `variant` prop
  // (v1/v2/v3) is gone. The winning bundle across this redesign round is "v2"
  // (denser p-3 rows; the "Now Playing" header carries the emphasis, so the
  // list recedes) — that's the single visual treatment CourseOutline renders
  // now, unconditionally. The contract itself never changed across variants:
  // a real Link to /watch/{lessonId}, current lesson identifiable via
  // aria-current="page".
  describe("row density/accent — locked to the v2 treatment", () => {
    it("marks the current lesson aria-current and keeps full-row links to /watch/{lessonId}", () => {
      render(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-2" />);

      const currentRow = screen.getByRole("link", { name: /In Progress Lesson/ });
      expect(currentRow).toHaveAttribute("aria-current", "page");
      expect(currentRow).toHaveAttribute("href", "/watch/lesson-2");
      expect(within(currentRow).getByText(WATCH_COPY.rail.nowPlaying)).toBeInTheDocument();

      const otherRow = screen.getByRole("link", { name: /Completed Lesson/ });
      expect(otherRow).toHaveAttribute("href", "/watch/lesson-1");
      expect(otherRow).not.toHaveAttribute("aria-current");
    });

    it("renders the denser v2 row padding (p-3) and 2px current-lesson accent border", () => {
      render(<CourseOutline outline={outline} mode="watch" currentLessonId="lesson-2" />);

      const currentRow = screen.getByRole("link", { name: /In Progress Lesson/ });
      expect(currentRow.className).toMatch(/\bp-3\b/);
      expect(currentRow.className).toMatch(/\bborder-l-2\b/);
    });

    it("still calls onSelectLesson on a plain click and prevents navigation", async () => {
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
      await user.click(row);

      expect(onSelectLesson).toHaveBeenCalledExactlyOnceWith("lesson-2");
    });
  });
});
