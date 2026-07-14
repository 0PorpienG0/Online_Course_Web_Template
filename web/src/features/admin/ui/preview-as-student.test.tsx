// @vitest-environment jsdom
//
// F3 — PreviewAsStudent admin control. The real authorization/self-enroll
// boundary lives in preview-core.ts (previewCourse) — this pins the surface:
// a successful preview navigates to /courses/[slug], a refusal shows the
// mapped reason copy without navigating, and the button reflects a busy
// state while the action is pending. Mirrors course-delete-section.test.tsx.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const mockRouterPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

vi.mock("@/features/admin/preview", () => ({
  previewCourseAction: vi.fn(),
}));

import { previewCourseAction } from "@/features/admin/preview";
import { PreviewAsStudent } from "./preview-as-student";

const mockPreview = vi.mocked(previewCourseAction);

const COURSE_ID = "course-1";

beforeEach(() => {
  mockPreview.mockReset();
  mockRouterPush.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("PreviewAsStudent", () => {
  it("on click, calls previewCourseAction with the courseId and navigates to /courses/<slug> on success", async () => {
    mockPreview.mockResolvedValue({ ok: true, slug: "intro-to-react" });
    render(<PreviewAsStudent courseId={COURSE_ID} />);

    fireEvent.click(screen.getByRole("button", { name: /preview as student/i }));

    await waitFor(() =>
      expect(mockPreview).toHaveBeenCalledWith({ courseId: COURSE_ID }),
    );
    await waitFor(() =>
      expect(mockRouterPush).toHaveBeenCalledWith("/courses/intro-to-react"),
    );
  });

  it("shows mapped reason copy on failure and does not navigate", async () => {
    mockPreview.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(<PreviewAsStudent courseId={COURSE_ID} />);

    fireEvent.click(screen.getByRole("button", { name: /preview as student/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/courses you teach/i);
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("shows a fallback course_not_found copy on that specific refusal", async () => {
    mockPreview.mockResolvedValue({ ok: false, reason: "course_not_found" });
    render(<PreviewAsStudent courseId={COURSE_ID} />);

    fireEvent.click(screen.getByRole("button", { name: /preview as student/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/no longer exists/i);
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("shows a busy label and disables the button while the action is pending", async () => {
    let resolvePreview: (value: { ok: true; slug: string }) => void;
    mockPreview.mockReturnValue(
      new Promise((resolve) => {
        resolvePreview = resolve;
      }),
    );
    render(<PreviewAsStudent courseId={COURSE_ID} />);

    const button = screen.getByRole("button", { name: /preview as student/i });
    fireEvent.click(button);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /opening preview/i })).toBeDisabled(),
    );

    resolvePreview!({ ok: true, slug: "intro-to-react" });
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalled());
  });
});
