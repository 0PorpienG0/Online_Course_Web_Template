// @vitest-environment jsdom
//
// T4 — CourseDeleteSection admin UI (type-to-confirm course delete). The
// real authorization/confirmation boundary lives in delete-course-core.ts —
// this pins the surface: the delete button stays disabled until the typed
// title exactly matches, the enrollment count is shown prominently, a
// successful delete redirects to /admin/courses, and a refusal shows the
// mapped copy without navigating away.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const mockRouterPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

vi.mock("@/features/admin/courses", () => ({
  deleteCourseAction: vi.fn(),
}));

import { deleteCourseAction } from "@/features/admin/courses";
import { CourseDeleteSection } from "./course-delete-section";

const mockDelete = vi.mocked(deleteCourseAction);

const COURSE_ID = "course-1";
const TITLE = "Intro to React";

beforeEach(() => {
  mockDelete.mockReset();
  mockRouterPush.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("CourseDeleteSection", () => {
  it("shows the enrolled-student count prominently", () => {
    render(
      <CourseDeleteSection courseId={COURSE_ID} title={TITLE} enrollmentCount={7} />,
    );

    expect(screen.getByText(/7 enrolled students/i)).toBeInTheDocument();
  });

  it("keeps the delete button disabled until the typed title exactly matches", () => {
    render(
      <CourseDeleteSection courseId={COURSE_ID} title={TITLE} enrollmentCount={0} />,
    );

    const deleteButton = screen.getByRole("button", { name: /delete course/i });
    expect(deleteButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/type/i), { target: { value: "Intro to Rea" } });
    expect(deleteButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/type/i), { target: { value: TITLE } });
    expect(deleteButton).toBeEnabled();
  });

  it("on confirm, calls deleteCourseAction and redirects to /admin/courses on success", async () => {
    mockDelete.mockResolvedValue({ ok: true });
    render(
      <CourseDeleteSection courseId={COURSE_ID} title={TITLE} enrollmentCount={0} />,
    );

    fireEvent.change(screen.getByLabelText(/type/i), { target: { value: TITLE } });
    fireEvent.click(screen.getByRole("button", { name: /delete course/i }));

    await waitFor(() =>
      expect(mockDelete).toHaveBeenCalledWith({
        courseId: COURSE_ID,
        confirmationTitle: TITLE,
      }),
    );
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalledWith("/admin/courses"));
  });

  it("shows mapped reason copy on failure and does not redirect", async () => {
    mockDelete.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(
      <CourseDeleteSection courseId={COURSE_ID} title={TITLE} enrollmentCount={0} />,
    );

    fireEvent.change(screen.getByLabelText(/type/i), { target: { value: TITLE } });
    fireEvent.click(screen.getByRole("button", { name: /delete course/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/courses you teach/i);
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("shows confirmation_mismatch copy when the server refuses a stale/mismatched title", async () => {
    mockDelete.mockResolvedValue({ ok: false, reason: "confirmation_mismatch" });
    render(
      <CourseDeleteSection courseId={COURSE_ID} title={TITLE} enrollmentCount={0} />,
    );

    fireEvent.change(screen.getByLabelText(/type/i), { target: { value: TITLE } });
    fireEvent.click(screen.getByRole("button", { name: /delete course/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/didn.t match/i);
    expect(mockRouterPush).not.toHaveBeenCalled();
  });
});
