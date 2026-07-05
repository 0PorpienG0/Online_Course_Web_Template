// @vitest-environment jsdom
//
// T5-ui — CourseTreeEditor admin UI. All five server actions are mocked;
// these tests pin the surface: sections+lessons render in order, add-section/
// add-lesson call the right action with the right args, rename swaps in an
// inline form and calls renameNodeAction, delete requires a confirm click
// before calling deleteNodeAction, up/down call reorderNodeAction with the
// correct direction and are disabled at the ends of each sibling list, the
// empty state shows when there are no sections, and router.refresh() runs
// after every successful mutation (mirrors enroll-form.test.tsx /
// course-delete-section.test.tsx's mocking + assertion idiom).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

const mockRouterRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRouterRefresh }),
}));

vi.mock("@/features/admin/content-nodes", () => ({
  createSectionAction: vi.fn(),
  createLessonAction: vi.fn(),
  renameNodeAction: vi.fn(),
  deleteNodeAction: vi.fn(),
  reorderNodeAction: vi.fn(),
}));

import {
  createSectionAction,
  createLessonAction,
  renameNodeAction,
  deleteNodeAction,
  reorderNodeAction,
} from "@/features/admin/content-nodes";
import { CourseTreeEditor } from "./course-tree-editor";
import type { AdminCourseTree } from "@/features/admin/content-node-core";

const mockCreateSection = vi.mocked(createSectionAction);
const mockCreateLesson = vi.mocked(createLessonAction);
const mockRename = vi.mocked(renameNodeAction);
const mockDelete = vi.mocked(deleteNodeAction);
const mockReorder = vi.mocked(reorderNodeAction);

const COURSE_ID = "course-1";

const TWO_SECTION_TREE: AdminCourseTree = {
  sections: [
    {
      id: "sec-1",
      title: "Section One",
      order: 1,
      lessons: [
        { id: "les-1", title: "Lesson A", order: 1 },
        { id: "les-2", title: "Lesson B", order: 2 },
      ],
    },
    {
      id: "sec-2",
      title: "Section Two",
      order: 2,
      lessons: [],
    },
  ],
};

const EMPTY_TREE: AdminCourseTree = { sections: [] };

beforeEach(() => {
  mockCreateSection.mockReset();
  mockCreateLesson.mockReset();
  mockRename.mockReset();
  mockDelete.mockReset();
  mockReorder.mockReset();
  mockRouterRefresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("CourseTreeEditor", () => {
  it("renders sections and lessons in order", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} />);

    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Section One", "Section Two"]);

    expect(screen.getByText("Lesson A")).toBeInTheDocument();
    expect(screen.getByText("Lesson B")).toBeInTheDocument();
    expect(screen.getByText(/no lessons yet/i)).toBeInTheDocument();
  });

  it("shows the empty state when there are no sections", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} />);
    expect(screen.getByText(/no sections yet/i)).toBeInTheDocument();
  });

  it("adds a section with the right args and refreshes on success", async () => {
    mockCreateSection.mockResolvedValue({ ok: true, nodeId: "new-sec" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} />);

    fireEvent.change(screen.getByLabelText(/new section title/i), {
      target: { value: "Intro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add section/i }));

    await waitFor(() =>
      expect(mockCreateSection).toHaveBeenCalledWith({ courseId: COURSE_ID, title: "Intro" }),
    );
    await waitFor(() => expect(mockRouterRefresh).toHaveBeenCalled());
  });

  it("adds a lesson under the right section and refreshes on success", async () => {
    mockCreateLesson.mockResolvedValue({ ok: true, nodeId: "new-les" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} />);

    const lessonInput = screen.getByLabelText(/new lesson title for section one/i);
    fireEvent.change(lessonInput, { target: { value: "Lesson C" } });
    const lessonForm = lessonInput.closest("form");
    if (!lessonForm) throw new Error("expected the lesson input to be inside a form");
    fireEvent.click(within(lessonForm).getByRole("button", { name: /^add lesson$/i }));

    await waitFor(() =>
      expect(mockCreateLesson).toHaveBeenCalledWith({ sectionId: "sec-1", title: "Lesson C" }),
    );
    await waitFor(() => expect(mockRouterRefresh).toHaveBeenCalled());
  });

  it("renames a node via the inline form", async () => {
    mockRename.mockResolvedValue({ ok: true });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} />);

    fireEvent.click(screen.getByRole("button", { name: /rename section section one/i }));
    const input = screen.getByLabelText(/rename section section one/i);
    fireEvent.change(input, { target: { value: "Section One Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(mockRename).toHaveBeenCalledWith({ nodeId: "sec-1", title: "Section One Renamed" }),
    );
    await waitFor(() => expect(mockRouterRefresh).toHaveBeenCalled());
  });

  it("deletes a node only after the confirm click", async () => {
    mockDelete.mockResolvedValue({ ok: true });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} />);

    fireEvent.click(screen.getByRole("button", { name: /delete lesson lesson a/i }));
    expect(mockDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith({ nodeId: "les-1" }));
    await waitFor(() => expect(mockRouterRefresh).toHaveBeenCalled());
  });

  it("cancels a pending delete confirm without calling the action", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} />);

    fireEvent.click(screen.getByRole("button", { name: /delete lesson lesson a/i }));
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));

    expect(mockDelete).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /confirm delete/i })).not.toBeInTheDocument();
  });

  it("reorders a node with the correct direction", async () => {
    mockReorder.mockResolvedValue({ ok: true });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} />);

    fireEvent.click(screen.getByRole("button", { name: /move lesson lesson b up/i }));

    await waitFor(() =>
      expect(mockReorder).toHaveBeenCalledWith({ nodeId: "les-2", direction: "up" }),
    );
    await waitFor(() => expect(mockRouterRefresh).toHaveBeenCalled());
  });

  it("disables up on the first sibling and down on the last sibling", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} />);

    expect(screen.getByRole("button", { name: /move section section one up/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /move section section two down/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /move lesson lesson a up/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /move lesson lesson b down/i })).toBeDisabled();

    // The non-edge ends stay enabled.
    expect(screen.getByRole("button", { name: /move section section one down/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /move lesson lesson a down/i })).toBeEnabled();
  });

  it("shows the error copy when an action refuses", async () => {
    mockCreateSection.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} />);

    fireEvent.change(screen.getByLabelText(/new section title/i), {
      target: { value: "Intro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add section/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/courses you teach/i);
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("surfaces a fallback error when an action throws (does not hang pending)", async () => {
    mockCreateSection.mockRejectedValue(new Error("boom"));
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} />);

    fireEvent.change(screen.getByLabelText(/new section title/i), {
      target: { value: "Intro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add section/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(screen.getByRole("button", { name: /add section/i })).toBeEnabled();
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("keeps the delete confirm open when the delete action throws", async () => {
    mockDelete.mockRejectedValue(new Error("boom"));
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} />);

    fireEvent.click(screen.getByRole("button", { name: /delete lesson lesson a/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /confirm delete/i })).toBeInTheDocument();
  });
});
