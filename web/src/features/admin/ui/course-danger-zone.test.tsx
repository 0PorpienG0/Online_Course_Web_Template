// @vitest-environment jsdom
//
// Locked decision (editor-list-danger-pick-lock-decisions, decision C):
// the always-visible CourseDeleteSection gets a click-to-reveal outer wrap,
// CourseDangerZone. This pins the reveal behavior only — CourseDeleteSection's
// own internals (confirm-to-delete, redirect, error copy) are already pinned
// by course-delete-section.test.tsx and stay untouched here.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockRouterPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

vi.mock("@/features/admin/courses", () => ({
  deleteCourseAction: vi.fn(),
}));

import { CourseDangerZone } from "./course-danger-zone";

const COURSE_ID = "course-1";
const TITLE = "Intro to React";

beforeEach(() => {
  mockRouterPush.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("CourseDangerZone", () => {
  it("initially shows only the reveal button, not CourseDeleteSection's content", () => {
    render(<CourseDangerZone courseId={COURSE_ID} title={TITLE} enrollmentCount={7} />);

    expect(screen.getByRole("button", { name: "ลบคอร์ส" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/type/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete course/i })).not.toBeInTheDocument();
  });

  it("reveals CourseDeleteSection's content when the reveal button is clicked", async () => {
    const user = userEvent.setup();
    render(<CourseDangerZone courseId={COURSE_ID} title={TITLE} enrollmentCount={7} />);

    await user.click(screen.getByRole("button", { name: "ลบคอร์ส" }));

    expect(screen.getByLabelText(/type/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete course/i })).toBeInTheDocument();
  });
});
