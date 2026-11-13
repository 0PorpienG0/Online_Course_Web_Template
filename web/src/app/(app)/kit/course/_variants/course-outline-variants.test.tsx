// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

// Contract coverage for the LOCKED CourseOutline (Phase 5 pick: card-per-
// chapter, promoted to features/course-site/course-home-outline). The board
// once ran three candidates; the surviving one still has to honor the shared
// CONTRACT (every title renders, the resume target is unmistakable, a null
// watchedFraction draws no meter, a coming-soon lesson has no play affordance,
// both fixtures survive) rather than per-variant pixels. The `it.each` blocks
// below iterate the (now single-entry) variant array, so the contract runs
// against the locked component. Mirrors the RTL idiom in
// src/features/sidebar/app-sidebar.test.tsx.

import { deriveCourseHomeView, type OutlineChapterView, type OutlineLessonView } from "../_derive";
import { courseHomeFresh, courseHomePrimary } from "../_fixtures";
import { courseOutlineVariants } from "./course-outline-variants";

const NOW = new Date("2026-07-15T12:00:00+07:00");

const primaryView = deriveCourseHomeView(courseHomePrimary, NOW);
const freshView = deriveCourseHomeView(courseHomeFresh, NOW);

function flattenLessons(chapters: OutlineChapterView[]): OutlineLessonView[] {
  return chapters.flatMap((chapter) => chapter.lessons);
}

const THAI_SCRIPT = /[฀-๿]/;

describe("courseOutlineVariants", () => {
  it("exposes exactly the one locked direction, id v1", () => {
    expect(courseOutlineVariants).toHaveLength(1);
    expect(courseOutlineVariants.map((v) => v.id)).toEqual(["v1"]);
  });

  it.each(courseOutlineVariants)("$id has a Thai name and blurb", ({ name, blurb }) => {
    expect(name.length).toBeGreaterThan(0);
    expect(blurb.length).toBeGreaterThan(0);
    expect(THAI_SCRIPT.test(name)).toBe(true);
    expect(THAI_SCRIPT.test(blurb)).toBe(true);
  });

  it.each(courseOutlineVariants)("$id renders every lesson title (primary fixture)", ({ Component }) => {
    render(<Component chapters={primaryView.chapters} />);

    for (const lesson of flattenLessons(primaryView.chapters)) {
      expect(screen.getByText(lesson.title)).toBeInTheDocument();
    }
  });

  it.each(courseOutlineVariants)("$id renders every chapter title (primary fixture)", ({ Component }) => {
    render(<Component chapters={primaryView.chapters} />);

    for (const chapter of primaryView.chapters) {
      expect(screen.getByText(chapter.title)).toBeInTheDocument();
    }
  });

  it.each(courseOutlineVariants)(
    "$id marks exactly one lesson tree-wide as the resume target",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      expect(screen.getAllByTestId("outline-resume-target")).toHaveLength(1);
    },
  );

  it.each(courseOutlineVariants)(
    "$id draws no progress meter for a lesson with a null watchedFraction",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      const nullFractionLessons = flattenLessons(primaryView.chapters).filter(
        (lesson) => lesson.watchedFraction === null,
      );
      // Sanity: the primary fixture actually has null-fraction lessons
      // (completed / unknown-duration / never-started / coming-soon).
      expect(nullFractionLessons.length).toBeGreaterThan(0);

      for (const lesson of nullFractionLessons) {
        const row = screen.getByTestId(`outline-lesson-${lesson.id}`);
        expect(within(row).queryByRole("progressbar")).not.toBeInTheDocument();
      }
    },
  );

  it.each(courseOutlineVariants)(
    "$id draws a progressbar with the right aria-valuenow for a lesson with a known watchedFraction",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      const withFraction = flattenLessons(primaryView.chapters).find(
        (lesson) => lesson.watchedFraction !== null,
      );
      expect(withFraction).toBeDefined();

      const row = screen.getByTestId(`outline-lesson-${withFraction!.id}`);
      const meter = within(row).getByRole("progressbar");
      const expectedValue = Math.round(withFraction!.watchedFraction! * 100);

      expect(meter).toHaveAttribute("aria-valuenow", String(expectedValue));
      expect(meter).toHaveAttribute("aria-valuemin", "0");
      expect(meter).toHaveAttribute("aria-valuemax", "100");
    },
  );

  it.each(courseOutlineVariants)(
    "$id shows a coming-soon marker and no play affordance for a hasVideo:false lesson",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      const comingSoon = flattenLessons(primaryView.chapters).find((lesson) => !lesson.hasVideo);
      expect(comingSoon).toBeDefined();

      const row = screen.getByTestId(`outline-lesson-${comingSoon!.id}`);
      expect(within(row).getByText("เร็ว ๆ นี้")).toBeInTheDocument();
      expect(within(row).queryByRole("link")).not.toBeInTheDocument();
      expect(within(row).queryByRole("button")).not.toBeInTheDocument();
      expect(within(row).queryByRole("progressbar")).not.toBeInTheDocument();
    },
  );

  it.each(courseOutlineVariants)(
    "$id surfaces chapter-level percentComplete + completedCount/totalCount and a progress rail",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      for (const chapter of primaryView.chapters) {
        const section = screen.getByTestId(`outline-chapter-${chapter.id}`);

        expect(
          within(section).getByText(`${chapter.completedCount}/${chapter.totalCount} บทเรียน`),
        ).toBeInTheDocument();
        expect(within(section).getByText(`${chapter.percentComplete}%`)).toBeInTheDocument();

        const rail = screen.getByTestId(`outline-chapter-rail-${chapter.id}`);
        expect(rail).toHaveAttribute("role", "progressbar");
        expect(rail).toHaveAttribute("aria-valuenow", String(chapter.percentComplete));
      }
    },
  );

  it.each(courseOutlineVariants)(
    "$id survives the fresh, nothing-started, single-chapter fixture with no lesson meters",
    ({ Component }) => {
      render(<Component chapters={freshView.chapters} />);

      for (const lesson of flattenLessons(freshView.chapters)) {
        expect(screen.getByText(lesson.title)).toBeInTheDocument();
        const row = screen.getByTestId(`outline-lesson-${lesson.id}`);
        expect(within(row).queryByRole("progressbar")).not.toBeInTheDocument();
      }

      // Nothing started, but a resume/start target is still designated
      // (deriveContinueAction points at the first lesson).
      expect(screen.getAllByTestId("outline-resume-target")).toHaveLength(1);

      for (const chapter of freshView.chapters) {
        expect(chapter.percentComplete).toBe(0);
        const rail = screen.getByTestId(`outline-chapter-rail-${chapter.id}`);
        expect(rail).toHaveAttribute("aria-valuenow", "0");
      }
    },
  );

  it.each(courseOutlineVariants)(
    "$id never renders the literal word Resume as the meter",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      expect(screen.queryByText("Resume")).not.toBeInTheDocument();
    },
  );

  // ── Interaction pass (Phase 5 follow-up): full-row links, resume-only
  // open chapters, native <details>/<summary>, hover wash + chevron. ──

  it.each(courseOutlineVariants)(
    "$id links every hasVideo lesson row to /watch/{lessonId} with a real href",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      for (const lesson of flattenLessons(primaryView.chapters)) {
        const row = screen.getByTestId(`outline-lesson-${lesson.id}`);

        if (lesson.hasVideo) {
          const link = within(row).getByRole("link");
          expect(link).toHaveAttribute("href", `/watch/${lesson.id}`);
        } else {
          expect(within(row).queryByRole("link")).not.toBeInTheDocument();
        }
      }
    },
  );

  it.each(courseOutlineVariants)(
    "$id links even a COMPLETED hasVideo lesson row (rewatch is legal)",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      const completedLesson = flattenLessons(primaryView.chapters).find(
        (lesson) => lesson.hasVideo && lesson.progress.completed,
      );
      expect(completedLesson).toBeDefined();

      const row = screen.getByTestId(`outline-lesson-${completedLesson!.id}`);
      const link = within(row).getByRole("link");
      expect(link).toHaveAttribute("href", `/watch/${completedLesson!.id}`);
    },
  );

  it.each(courseOutlineVariants)(
    "$id renders each chapter as a native <details>, open ONLY for the chapter holding the resume target",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      const resumeChapter = primaryView.chapters.find((chapter) =>
        chapter.lessons.some((lesson) => lesson.isResumeTarget),
      );
      expect(resumeChapter).toBeDefined();

      for (const chapter of primaryView.chapters) {
        const details = screen.getByTestId(`outline-chapter-${chapter.id}`);
        expect(details.tagName).toBe("DETAILS");

        if (chapter.id === resumeChapter!.id) {
          expect(details).toHaveAttribute("open");
        } else {
          expect(details).not.toHaveAttribute("open");
        }
      }
    },
  );

  it.each(courseOutlineVariants)(
    "$id renders every chapter collapsed when no lesson is a resume target",
    ({ Component }) => {
      const noResume: OutlineChapterView[] = primaryView.chapters.map((chapter) => ({
        ...chapter,
        lessons: chapter.lessons.map((lesson) => ({ ...lesson, isResumeTarget: false })),
      }));

      render(<Component chapters={noResume} />);

      for (const chapter of noResume) {
        const details = screen.getByTestId(`outline-chapter-${chapter.id}`);
        expect(details).not.toHaveAttribute("open");
      }
    },
  );

  it.each(courseOutlineVariants)(
    "$id keeps the chapter header (title, %, count, rail) inside a <summary> so a collapsed card still shows it",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      for (const chapter of primaryView.chapters) {
        const details = screen.getByTestId(`outline-chapter-${chapter.id}`);
        const summary = details.querySelector("summary");
        expect(summary).not.toBeNull();

        expect(within(summary as HTMLElement).getByText(chapter.title)).toBeInTheDocument();
        expect(
          within(summary as HTMLElement).getByText(`${chapter.percentComplete}%`),
        ).toBeInTheDocument();
        expect(
          within(summary as HTMLElement).getByText(
            `${chapter.completedCount}/${chapter.totalCount} บทเรียน`,
          ),
        ).toBeInTheDocument();

        const rail = screen.getByTestId(`outline-chapter-rail-${chapter.id}`);
        expect(summary!.contains(rail)).toBe(true);
      }
    },
  );

  it.each(courseOutlineVariants)(
    "$id puts every lesson row OUTSIDE the <summary> (native <details> hides only these on collapse)",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      for (const chapter of primaryView.chapters) {
        const details = screen.getByTestId(`outline-chapter-${chapter.id}`);
        const summary = details.querySelector("summary") as HTMLElement;

        for (const lesson of chapter.lessons) {
          const row = screen.getByTestId(`outline-lesson-${lesson.id}`);
          expect(summary.contains(row)).toBe(false);
          expect(details.contains(row)).toBe(true);
        }
      }
    },
  );

  it.each(courseOutlineVariants)(
    "$id's chapter chevron is aria-hidden and monochrome (never a tone color)",
    ({ Component }) => {
      render(<Component chapters={primaryView.chapters} />);

      const TONE_CLASSES = [
        "text-primary",
        "text-accent-foreground",
        "text-brand",
        "text-brand-ink",
        "text-warning",
        "text-success",
        "text-error",
        "text-destructive",
      ];

      for (const chapter of primaryView.chapters) {
        const details = screen.getByTestId(`outline-chapter-${chapter.id}`);
        const summary = details.querySelector("summary") as HTMLElement;
        const chevron = within(summary).getByTestId(`outline-chapter-chevron-${chapter.id}`);

        expect(chevron).toHaveAttribute("aria-hidden", "true");

        const chevronClass = chevron.getAttribute("class") ?? "";
        expect(chevronClass).toContain("text-muted-foreground");
        for (const toneClass of TONE_CLASSES) {
          expect(chevronClass).not.toContain(toneClass);
        }
      }
    },
  );
});
