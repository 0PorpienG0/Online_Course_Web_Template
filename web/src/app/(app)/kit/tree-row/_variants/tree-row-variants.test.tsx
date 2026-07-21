// @vitest-environment jsdom
//
// Shared behavioral contract for all three course tree-row presentations
// (full button row / kebab menu / two-tier disclosure). Every direction must
// render every real upload state (course-tree-editor.tsx ~lines 1080-1186),
// the Draft badge only for unpublished lessons, the real Thai duration
// formatter's output, tabular-nums on every user-facing number, and every
// reorder/publish/rename/delete control with its aria-label — regardless of
// how the action cluster is arranged. The arrangement itself (always-visible
// vs kebab vs two-tier disclosure) is then tested per variant below, since
// that mechanic is exactly what differs between the three directions.

import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { formatLessonDuration } from "@/features/player/outline-core";
import { FIXTURE_COURSE_ID, treeRowCourseFixture } from "../_fixtures";
import {
  lessonDeleteLabel,
  lessonEditChaptersLabel,
  lessonKebabLabel,
  lessonMoveDownLabel,
  lessonMoveUpLabel,
  lessonPublishLabel,
  lessonRenameLabel,
  lessonSecondaryLabel,
  reuploadVideoLabel,
  sectionCollapseLabel,
  sectionDeleteLabel,
  sectionKebabLabel,
  sectionMoveDownLabel,
  sectionMoveUpLabel,
  sectionRenameLabel,
  sectionSecondaryLabel,
  sectionUnpublishLabel,
  treeRowVariants,
  uploadVideoLabel,
} from "./tree-row-variants";

const [section1, section2] = treeRowCourseFixture.sections;

const LESSON_NONE = section1.lessons[0]; // no video yet
const LESSON_CREATING = section1.lessons[1]; // TUS session being minted
const LESSON_UPLOADING = section1.lessons[2]; // live percent
const LESSON_PROCESSING = section1.lessons[3]; // Bunny transcoding
const LESSON_ERRORED = section1.lessons[4]; // destructive alert + retry
const LESSON_FINISHED_PUBLISHED = section1.lessons[5];
const LESSON_FINISHED_DRAFT = section1.lessons[6];

if (LESSON_UPLOADING.upload.phase !== "uploading") {
  throw new Error("fixture assumption broken: LESSON_UPLOADING must be phase 'uploading'");
}
const UPLOADING_PERCENT = LESSON_UPLOADING.upload.progress;

if (LESSON_ERRORED.upload.phase !== "errored") {
  throw new Error("fixture assumption broken: LESSON_ERRORED must be phase 'errored'");
}
const ERROR_MESSAGE = LESSON_ERRORED.upload.message;

describe.each(treeRowVariants)("$id $name — upload-state anatomy (shared across directions)", ({ Component }) => {
  it("no-video lesson renders an upload affordance with the real aria-label", () => {
    render(<Component course={treeRowCourseFixture} />);
    expect(screen.getByLabelText(uploadVideoLabel(LESSON_NONE.title))).toBeInTheDocument();
  });

  it("'creating' lesson shows the Preparing… message", () => {
    render(<Component course={treeRowCourseFixture} />);
    expect(screen.getByText("กำลังเตรียมอัปโหลด…")).toBeInTheDocument();
  });

  it("'uploading' lesson renders a progressbar with aria-valuenow and the live percent, tabular-nums", () => {
    render(<Component course={treeRowCourseFixture} />);

    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", String(UPLOADING_PERCENT));
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");

    const percentNode = screen.getByText(String(UPLOADING_PERCENT));
    expect(percentNode.className).toContain("tabular-nums");
  });

  it("'processing' lesson renders a polite status line", () => {
    render(<Component course={treeRowCourseFixture} />);
    const status = screen.getByText("กำลังประมวลผลวิดีโอ…");
    expect(status.closest('[role="status"]')).toBeTruthy();
  });

  it("'errored' lesson renders a destructive alert with the real message and a Re-upload affordance", () => {
    render(<Component course={treeRowCourseFixture} />);
    expect(screen.getByRole("alert")).toHaveTextContent(ERROR_MESSAGE);
    expect(screen.getByLabelText(reuploadVideoLabel(LESSON_ERRORED.title))).toBeInTheDocument();
  });

  it("'finished' + published lesson shows the ready status and an ENABLED Edit-chapters link", () => {
    render(<Component course={treeRowCourseFixture} />);
    expect(screen.getAllByText("วิดีโอพร้อมใช้งาน").length).toBeGreaterThan(0);

    const link = screen.getByRole("link", {
      name: lessonEditChaptersLabel(LESSON_FINISHED_PUBLISHED.title),
    });
    expect(link).toHaveAttribute(
      "href",
      `/admin/courses/${FIXTURE_COURSE_ID}/lessons/${LESSON_FINISHED_PUBLISHED.id}/chapters`,
    );
  });

  it("Draft badge appears only on the unpublished finished lesson, not its published sibling", () => {
    render(<Component course={treeRowCourseFixture} />);

    const publishedRow = screen.getByText(LESSON_FINISHED_PUBLISHED.title).closest("li")!;
    expect(within(publishedRow).queryByText("ฉบับร่าง")).not.toBeInTheDocument();

    const draftRow = screen.getByText(LESSON_FINISHED_DRAFT.title).closest("li")!;
    expect(within(draftRow).getByText("ฉบับร่าง")).toBeInTheDocument();
    expect(
      within(draftRow).getByRole("link", { name: lessonEditChaptersLabel(LESSON_FINISHED_DRAFT.title) }),
    ).toBeInTheDocument();
  });

  it("Edit-chapters stays a disabled control (never a link) for every non-finished lesson", () => {
    render(<Component course={treeRowCourseFixture} />);

    for (const lesson of [LESSON_NONE, LESSON_CREATING, LESSON_UPLOADING, LESSON_PROCESSING, LESSON_ERRORED]) {
      const control = screen.getByLabelText(lessonEditChaptersLabel(lesson.title));
      expect(control.tagName).toBe("BUTTON");
      expect(control).toBeDisabled();
    }
  });

  it("renders the real Thai duration label for a lesson with a known duration, tabular-nums", () => {
    render(<Component course={treeRowCourseFixture} />);

    const expected = formatLessonDuration(LESSON_FINISHED_PUBLISHED.durationSeconds);
    expect(expected).toBe("12 นาที"); // 720s, sanity-checks the fixture too
    const node = screen.getByText(expected!);
    expect(node.className).toContain("tabular-nums");
  });

  it("omits the duration label entirely for a lesson with no recorded duration", () => {
    expect(formatLessonDuration(LESSON_NONE.durationSeconds)).toBeNull();
    render(<Component course={treeRowCourseFixture} />);
    // The no-video lesson's row must not show a stray duration string.
    const row = screen.getByText(LESSON_NONE.title).closest("li")!;
    expect(within(row).queryByText(/นาที|ชม\./)).not.toBeInTheDocument();
  });

  it("renders section reorder controls disabled only at the true boundary", () => {
    render(<Component course={treeRowCourseFixture} />);
    expect(screen.getByLabelText(sectionMoveUpLabel(section1.title))).toBeDisabled();
    expect(screen.getByLabelText(sectionMoveDownLabel(section1.title))).not.toBeDisabled();
    expect(screen.getByLabelText(sectionMoveUpLabel(section2.title))).not.toBeDisabled();
    expect(screen.getByLabelText(sectionMoveDownLabel(section2.title))).toBeDisabled();
  });

  it("renders lesson reorder controls disabled only at the true boundary", () => {
    render(<Component course={treeRowCourseFixture} />);
    const first = section1.lessons[0];
    const last = section1.lessons[section1.lessons.length - 1];
    expect(screen.getByLabelText(lessonMoveUpLabel(first.title))).toBeDisabled();
    expect(screen.getByLabelText(lessonMoveDownLabel(first.title))).not.toBeDisabled();
    expect(screen.getByLabelText(lessonMoveUpLabel(last.title))).not.toBeDisabled();
    expect(screen.getByLabelText(lessonMoveDownLabel(last.title))).toBeDisabled();
  });
});

describe("v1 แถวปุ่มเต็ม — every action stays visible without interaction", () => {
  const Component = treeRowVariants.find((v) => v.id === "v1")!.Component;

  it("shows publish/rename/delete for the lesson and rename/delete for the section up front", () => {
    render(<Component course={treeRowCourseFixture} />);
    const lesson = LESSON_FINISHED_PUBLISHED;

    expect(screen.getByLabelText(lessonPublishLabel(lesson.title, lesson.published))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonRenameLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonDeleteLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByLabelText(sectionRenameLabel(section1.title))).toBeInTheDocument();
    expect(screen.getByLabelText(sectionDeleteLabel(section1.title))).toBeInTheDocument();
  });
});

describe("v2 เมนูจุดไข่ปลา — secondary actions tuck into a kebab menu", () => {
  const Component = treeRowVariants.find((v) => v.id === "v2")!.Component;

  it("hides lesson publish/rename/delete until the kebab trigger is opened", () => {
    render(<Component course={treeRowCourseFixture} />);
    const lesson = LESSON_FINISHED_PUBLISHED;

    expect(screen.queryByLabelText(lessonRenameLabel(lesson.title))).not.toBeInTheDocument();
    expect(screen.queryByLabelText(lessonDeleteLabel(lesson.title))).not.toBeInTheDocument();

    const trigger = screen.getByLabelText(lessonKebabLabel(lesson.title));
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    expect(screen.getByLabelText(lessonPublishLabel(lesson.title, lesson.published))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonRenameLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonDeleteLabel(lesson.title))).toBeInTheDocument();
  });

  it("keeps reorder + Edit chapters visible without opening the menu", () => {
    render(<Component course={treeRowCourseFixture} />);
    const lesson = LESSON_FINISHED_PUBLISHED;

    expect(screen.getByLabelText(lessonMoveUpLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonMoveDownLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: lessonEditChaptersLabel(lesson.title) })).toBeInTheDocument();
  });

  it("hides section rename/delete until that section's kebab is opened", () => {
    render(<Component course={treeRowCourseFixture} />);
    expect(screen.queryByLabelText(sectionRenameLabel(section1.title))).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(sectionKebabLabel(section1.title)));

    expect(screen.getByLabelText(sectionRenameLabel(section1.title))).toBeInTheDocument();
    expect(screen.getByLabelText(sectionDeleteLabel(section1.title))).toBeInTheDocument();
  });
});

describe("v3 สองชั้น — secondary actions expand inline, never a floating menu", () => {
  const Component = treeRowVariants.find((v) => v.id === "v3")!.Component;

  it("hides publish/rename/delete until the inline disclosure opens, with no role=menu anywhere", () => {
    render(<Component course={treeRowCourseFixture} />);
    const lesson = LESSON_FINISHED_PUBLISHED;

    expect(screen.queryByLabelText(lessonRenameLabel(lesson.title))).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(lessonSecondaryLabel(lesson.title)));

    expect(screen.getByLabelText(lessonPublishLabel(lesson.title, lesson.published))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonRenameLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonDeleteLabel(lesson.title))).toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("keeps reorder + Edit chapters primary/inline without opening the disclosure", () => {
    render(<Component course={treeRowCourseFixture} />);
    const lesson = LESSON_FINISHED_PUBLISHED;

    expect(screen.getByLabelText(lessonMoveUpLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonMoveDownLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: lessonEditChaptersLabel(lesson.title) })).toBeInTheDocument();
  });

  it("section secondary actions (rename/delete) also expand inline via the same disclosure", () => {
    render(<Component course={treeRowCourseFixture} />);
    expect(screen.queryByLabelText(sectionRenameLabel(section1.title))).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(sectionSecondaryLabel(section1.title)));

    expect(screen.getByLabelText(sectionRenameLabel(section1.title))).toBeInTheDocument();
    expect(screen.getByLabelText(sectionDeleteLabel(section1.title))).toBeInTheDocument();
  });
});

describe("v4 ยุบ/ขยายบท + เมนูจุดไข่ปลา — composite of v2's kebab + v1's chip + v3's shell + per-section collapse", () => {
  const Component = treeRowVariants.find((v) => v.id === "v4")!.Component;

  it("hides lesson publish/rename/delete until that lesson's kebab trigger is opened", () => {
    render(<Component course={treeRowCourseFixture} />);
    const lesson = LESSON_FINISHED_PUBLISHED;

    expect(screen.queryByLabelText(lessonRenameLabel(lesson.title))).not.toBeInTheDocument();
    expect(screen.queryByLabelText(lessonDeleteLabel(lesson.title))).not.toBeInTheDocument();

    const trigger = screen.getByLabelText(lessonKebabLabel(lesson.title));
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    expect(screen.getByLabelText(lessonPublishLabel(lesson.title, lesson.published))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonRenameLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonDeleteLabel(lesson.title))).toBeInTheDocument();
  });

  it("hides section rename/delete/unpublish until that section's kebab is opened, and the new unpublish item carries the exact aria-label", () => {
    render(<Component course={treeRowCourseFixture} />);
    expect(screen.queryByLabelText(sectionRenameLabel(section1.title))).not.toBeInTheDocument();
    expect(screen.queryByLabelText(sectionUnpublishLabel(section1.title))).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(sectionKebabLabel(section1.title)));

    expect(screen.getByLabelText(sectionRenameLabel(section1.title))).toBeInTheDocument();
    expect(screen.getByLabelText(sectionUnpublishLabel(section1.title))).toBeInTheDocument();
    expect(screen.getByLabelText(sectionDeleteLabel(section1.title))).toBeInTheDocument();
  });

  it("keeps reorder + Edit chapters primary/inline for both section and lesson without opening a kebab", () => {
    render(<Component course={treeRowCourseFixture} />);
    const lesson = LESSON_FINISHED_PUBLISHED;

    expect(screen.getByLabelText(sectionMoveUpLabel(section1.title))).toBeInTheDocument();
    expect(screen.getByLabelText(sectionMoveDownLabel(section1.title))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonMoveUpLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByLabelText(lessonMoveDownLabel(lesson.title))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: lessonEditChaptersLabel(lesson.title) })).toBeInTheDocument();
  });

  it("renders the upload status on its own line below the title row, not inline beside the title (unlike v3's pill)", () => {
    render(<Component course={treeRowCourseFixture} />);
    const lesson = LESSON_FINISHED_PUBLISHED;

    const row = screen.getByText(lesson.title).closest("li")!;
    // The li's structure is exactly two direct children: the title row
    // (title/duration/badge + LessonActionsD) and, as a separate sibling
    // block, UploadChip's own rendered line.
    const titleRow = row.children[0] as HTMLElement;
    const chipLine = row.children[1] as HTMLElement;

    expect(within(titleRow).queryByText("วิดีโอพร้อมใช้งาน")).not.toBeInTheDocument();
    expect(within(chipLine).getByText("วิดีโอพร้อมใช้งาน")).toBeInTheDocument();
  });

  it("the finished status label and its CircleCheck icon both carry text-success-ink (the AA fix)", () => {
    render(<Component course={treeRowCourseFixture} />);

    const statusText = screen.getAllByText("วิดีโอพร้อมใช้งาน")[0];
    const statusContainer = statusText.closest('[role="status"]') as HTMLElement;
    expect(statusContainer).not.toBeNull();
    expect(statusContainer.className).toContain("text-success-ink");

    const icon = statusContainer.querySelector("svg")!;
    expect(icon.getAttribute("class")).toContain("text-success-ink");
  });

  it("per-section collapse defaults open (lesson content present with zero interaction) and clicking flips aria-expanded to false", () => {
    render(<Component course={treeRowCourseFixture} />);
    expect(screen.getByText(LESSON_FINISHED_PUBLISHED.title)).toBeInTheDocument();

    const trigger = screen.getByLabelText(sectionCollapseLabel(section1.title));
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("the kebab panel and the upload-chip line both carry the motion-safe entrance classes", () => {
    render(<Component course={treeRowCourseFixture} />);
    const lesson = LESSON_FINISHED_PUBLISHED;

    fireEvent.click(screen.getByLabelText(lessonKebabLabel(lesson.title)));
    const menu = screen.getByRole("menu");
    expect(menu.className).toContain("motion-safe:animate-in");
    expect(menu.className).toContain("motion-safe:fade-in");

    const row = screen.getByText(lesson.title).closest("li")!;
    const chipLine = row.children[1] as HTMLElement;
    expect(chipLine.className).toContain("motion-safe:animate-in");
    expect(chipLine.className).toContain("motion-safe:fade-in");
  });
});
