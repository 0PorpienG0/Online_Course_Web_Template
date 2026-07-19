// @vitest-environment jsdom
//
// PR2 / T1 — OutlineProgressHeader component tests.
//
// Pure extraction of the course-detail page's inline progress header
// ("N / M lessons" + thin progress bar). Covers 0%, partial, 100%, and the
// total = 0 divide-by-zero guard.

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { OutlineProgressHeader } from "./outline-progress-header";
import { WATCH_COPY } from "@/features/player/watch-copy";

describe("OutlineProgressHeader", () => {
  it("renders 0% when nothing is completed", () => {
    render(<OutlineProgressHeader completedCount={0} total={5} />);

    expect(screen.getByText(`0 / 5 ${WATCH_COPY.rail.lessonsUnit}`)).toBeInTheDocument();
    expect(screen.getByTestId("outline-progress-bar")).toHaveStyle({ width: "0%" });
  });

  it("renders a rounded partial percentage (2/5 -> 40%)", () => {
    render(<OutlineProgressHeader completedCount={2} total={5} />);

    expect(screen.getByText(`2 / 5 ${WATCH_COPY.rail.lessonsUnit}`)).toBeInTheDocument();
    expect(screen.getByTestId("outline-progress-bar")).toHaveStyle({ width: "40%" });
  });

  it("renders 100% when everything is completed", () => {
    render(<OutlineProgressHeader completedCount={5} total={5} />);

    expect(screen.getByText(`5 / 5 ${WATCH_COPY.rail.lessonsUnit}`)).toBeInTheDocument();
    expect(screen.getByTestId("outline-progress-bar")).toHaveStyle({ width: "100%" });
  });

  it("guards against divide-by-zero when total is 0", () => {
    render(<OutlineProgressHeader completedCount={0} total={0} />);

    expect(screen.getByText(`0 / 0 ${WATCH_COPY.rail.lessonsUnit}`)).toBeInTheDocument();
    const bar = screen.getByTestId("outline-progress-bar");
    expect(bar).toHaveStyle({ width: "0%" });
    expect(bar.getAttribute("style")).not.toContain("NaN");
  });

  it("shows the course total duration when provided", () => {
    render(<OutlineProgressHeader completedCount={1} total={3} courseTotal="45m" />);

    expect(screen.getByText("45m")).toBeInTheDocument();
  });

  it("omits the course total duration when not provided", () => {
    render(<OutlineProgressHeader completedCount={1} total={3} />);

    expect(screen.queryByText(/m$/)).not.toBeInTheDocument();
  });

  // Sidebar redesign (Phase 5) — LOCKED decision 3: "Now Playing leads" (the
  // old v2 branch) is the header's one and only rendering now. v1
  // ("quiet-rail") and v3 ("progress-led") are deleted, not kept behind a
  // flag; there is no more `variant` prop.
  describe("current-lesson lead line", () => {
    it("promotes the current lesson (and chapter) above the count as the header's lead", () => {
      render(
        <OutlineProgressHeader
          completedCount={1}
          total={4}
          currentLessonTitle="Intro to Hooks"
          currentChapterTitle="Chapter 1"
        />,
      );

      expect(screen.getByText("Intro to Hooks")).toBeInTheDocument();
      expect(screen.getByText("Chapter 1")).toBeInTheDocument();
      expect(screen.getByText(new RegExp(WATCH_COPY.rail.nowPlaying))).toBeInTheDocument();
      expect(screen.getByTestId("outline-progress-bar")).toHaveStyle({ width: "25%" });
    });

    // Edge case: no `currentLessonTitle` known (e.g. a call site with no
    // notion of "current"). Chosen behavior: skip the "Now playing" hero line
    // entirely and fall back to the plain count/bar — there is nothing
    // sensible to lead with, so the header quietly says less rather than
    // rendering an empty/placeholder hero.
    it("falls back to the plain count/bar when no current lesson is known", () => {
      render(<OutlineProgressHeader completedCount={1} total={4} />);

      expect(screen.queryByText(new RegExp(WATCH_COPY.rail.nowPlaying))).not.toBeInTheDocument();
      expect(screen.getByText(`1 / 4 ${WATCH_COPY.rail.lessonsUnit}`)).toBeInTheDocument();
    });

    it("falls back to the plain count/bar when currentLessonTitle is explicitly null", () => {
      render(
        <OutlineProgressHeader
          completedCount={1}
          total={4}
          currentLessonTitle={null}
          currentChapterTitle="Chapter 1"
        />,
      );

      expect(screen.queryByText(new RegExp(WATCH_COPY.rail.nowPlaying))).not.toBeInTheDocument();
      expect(screen.queryByText("Chapter 1")).not.toBeInTheDocument();
      expect(screen.getByText(`1 / 4 ${WATCH_COPY.rail.lessonsUnit}`)).toBeInTheDocument();
    });
  });
});
