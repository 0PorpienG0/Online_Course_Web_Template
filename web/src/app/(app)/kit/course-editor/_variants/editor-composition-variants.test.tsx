// @vitest-environment jsdom
//
// Shared + per-variant behavioral contract for the three admin course-editor
// page compositions (underline / pill / vertical rail). Every direction must:
//   - render the fixture without throwing
//   - expose all four Thai tab labels as real tabs
//   - actually switch panels on click (the tab MECHANISM is decided; this is
//     just proving each reskin didn't break it)
//   - render user-facing numbers with tabular-nums, never mono
// ...and each variant places PreviewAsStudent somewhere different — that
// placement is this board's one open loose end, so it gets its own,
// variant-specific assertion rather than a shared one.

import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { courseEditorFixture } from "../_fixtures";
import { editorCompositionVariants } from "./editor-composition-variants";

const TAB_LABELS = ["เนื้อหา", "รายละเอียด", "นักเรียน", "โซนอันตราย"];

function getVariant(id: "v1" | "v2" | "v3") {
  const variant = editorCompositionVariants.find((v) => v.id === id);
  if (!variant) throw new Error(`variant ${id} not found on the board`);
  return variant;
}

describe.each(editorCompositionVariants)("$id $name", ({ Component }) => {
  it("renders without throwing and shows the course title", () => {
    render(<Component course={courseEditorFixture} />);

    // The title appears at least in the page header — and again, verbatim,
    // in the Danger tab's type-to-confirm copy, so this allows >=1 rather
    // than asserting an exact count.
    expect(screen.getAllByText(courseEditorFixture.title).length).toBeGreaterThanOrEqual(1);
  });

  it("exposes all four Thai tab labels as real tabs", () => {
    render(<Component course={courseEditorFixture} />);

    for (const label of TAB_LABELS) {
      expect(screen.getByRole("tab", { name: label })).toBeInTheDocument();
    }
  });

  it("shows the Content panel by default, with the other three panels hidden", () => {
    render(<Component course={courseEditorFixture} />);

    expect(screen.getByTestId("panel-content")).toBeVisible();
    expect(screen.getByTestId("panel-details")).not.toBeVisible();
    expect(screen.getByTestId("panel-students")).not.toBeVisible();
    expect(screen.getByTestId("panel-danger")).not.toBeVisible();
  });

  it("switches panels on tab click — clicking Students shows Students and hides Content", () => {
    render(<Component course={courseEditorFixture} />);

    fireEvent.click(screen.getByRole("tab", { name: "นักเรียน" }));

    expect(screen.getByTestId("panel-students")).toBeVisible();
    expect(screen.getByTestId("panel-content")).not.toBeVisible();
    expect(screen.getByTestId("panel-details")).not.toBeVisible();
    expect(screen.getByTestId("panel-danger")).not.toBeVisible();
  });

  it("switches to the Danger panel and renders the delete confirmation copy", () => {
    render(<Component course={courseEditorFixture} />);

    fireEvent.click(screen.getByRole("tab", { name: "โซนอันตราย" }));

    const panel = screen.getByTestId("panel-danger");
    expect(panel).toBeVisible();
    expect(within(panel).getByText(new RegExp(String(courseEditorFixture.enrollmentCount)))).toBeInTheDocument();
  });

  it("renders the roster's enrollment count with tabular-nums, never mono", () => {
    render(<Component course={courseEditorFixture} />);

    fireEvent.click(screen.getByRole("tab", { name: "นักเรียน" }));

    const heading = screen.getByRole("heading", {
      name: new RegExp(`นักเรียน.*${courseEditorFixture.students.length}`),
    });
    const numberEl = within(heading).getByText(String(courseEditorFixture.students.length));
    expect(numberEl.className).toContain("tabular-nums");
    expect(numberEl.className).not.toMatch(/font-mono/);
  });

  it("renders at least one lesson duration in the Content tab with tabular-nums", () => {
    render(<Component course={courseEditorFixture} />);

    const firstLessonWithVideo = courseEditorFixture.sections
      .flatMap((s) => s.lessons)
      .find((l) => l.hasVideo)!;

    const durationEl = screen.getByText(firstLessonWithVideo.durationLabel);
    expect(durationEl.className).toContain("tabular-nums");
  });
});

// ---------------------------------------------------------------------------
// Per-variant Preview-placement assertions — the one thing this board must
// settle, so each variant's chosen location gets a dedicated, structural
// check (via the `data-testid` each variant stamped on its Preview button
// and its containing landmark), not a shared/generic one.
// ---------------------------------------------------------------------------

describe("v1 (เส้นใต้ต่อเนื่อง) — Preview is a persistent editor-header action", () => {
  const { Component } = getVariant("v1");

  it("shows the Preview control outside any tabpanel, visible regardless of active tab", () => {
    render(<Component course={courseEditorFixture} />);

    // Present and visible while Content is active (the default)...
    const preview = screen.getByTestId("editor-header-preview");
    expect(preview).toBeVisible();
    expect(preview.closest('[role="tabpanel"]')).toBeNull();

    // ...and still visible after switching away from Content.
    fireEvent.click(screen.getByRole("tab", { name: "โซนอันตราย" }));
    expect(screen.getByTestId("editor-header-preview")).toBeVisible();
  });

  it("does not duplicate the Preview control inside the Content tab", () => {
    render(<Component course={courseEditorFixture} />);

    const panel = screen.getByTestId("panel-content");
    expect(within(panel).queryByText("ดูตัวอย่างในมุมนักเรียน")).not.toBeInTheDocument();
  });
});

describe("v2 (แท็บแบบเม็ดยา) — Preview lives in the Content tab's aside", () => {
  const { Component } = getVariant("v2");

  it("places the Preview control inside the Content panel's aside, not the page header", () => {
    render(<Component course={courseEditorFixture} />);

    const aside = screen.getByTestId("content-aside");
    const preview = within(aside).getByTestId("content-aside-preview");
    expect(preview).toBeVisible();

    // The Content panel is its ancestor (Preview is tab-scoped, not global).
    const panel = screen.getByTestId("panel-content");
    expect(within(panel).getByTestId("content-aside-preview")).toBe(preview);
  });

  it("hides the Preview control when a different tab is active (it's Content-scoped)", () => {
    render(<Component course={courseEditorFixture} />);

    fireEvent.click(screen.getByRole("tab", { name: "รายละเอียด" }));

    expect(screen.getByTestId("content-aside-preview")).not.toBeVisible();
  });
});

describe("v3 (รางแนวตั้ง) — Preview lives in the Content tab's local header", () => {
  const { Component } = getVariant("v3");

  it("places the Preview control inside the Content tab's own local header row", () => {
    render(<Component course={courseEditorFixture} />);

    const localHeader = screen.getByTestId("content-local-header");
    const preview = within(localHeader).getByTestId("content-local-preview");
    expect(preview).toBeVisible();

    const panel = screen.getByTestId("panel-content");
    expect(within(panel).getByTestId("content-local-preview")).toBe(preview);
  });

  it("hides the Preview control when a different tab is active (it's Content-scoped)", () => {
    render(<Component course={courseEditorFixture} />);

    fireEvent.click(screen.getByRole("tab", { name: "นักเรียน" }));

    expect(screen.getByTestId("content-local-preview")).not.toBeVisible();
  });
});
