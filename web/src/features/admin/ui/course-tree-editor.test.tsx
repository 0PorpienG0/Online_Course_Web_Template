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
//
// T8 — per-lesson video upload (TUS). content-video.ts's server actions and
// tus-js-client are both mocked; the tus mock captures the options object
// passed to `new tus.Upload(file, opts)` so the test can manually fire
// opts.onProgress/opts.onSuccess without a real network upload. The critical
// property under test is STATE ISOLATION: an in-flight upload for one lesson
// must never disable any other lesson's controls, any other section, or the
// add-section form (the upload path never touches the global `pending`).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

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
  setLessonPublishedAction: vi.fn(),
  setCoursePublishedAction: vi.fn(),
}));

vi.mock("@/features/admin/content-video", () => ({
  createVideoAction: vi.fn(),
  refreshStatusAction: vi.fn(),
  markUploadInterruptedAction: vi.fn(),
  heartbeatUploadAction: vi.fn(),
}));

type CapturedTusOptions = {
  onProgress?: (sent: number, total: number) => void;
  onSuccess?: () => void | Promise<void>;
  onError?: (error: unknown) => void;
  [key: string]: unknown;
};

let mockCapturedTusOptions: CapturedTusOptions[] = [];
const mockTusStart = vi.fn();

vi.mock("tus-js-client", () => {
  class FakeTusUpload {
    constructor(_file: File, opts: CapturedTusOptions) {
      mockCapturedTusOptions.push(opts);
    }
    start(...args: unknown[]) {
      return mockTusStart(...args);
    }
  }
  return { Upload: FakeTusUpload };
});

import {
  createSectionAction,
  createLessonAction,
  renameNodeAction,
  deleteNodeAction,
  reorderNodeAction,
  setLessonPublishedAction,
  setCoursePublishedAction,
} from "@/features/admin/content-nodes";
import {
  createVideoAction,
  refreshStatusAction,
  markUploadInterruptedAction,
  heartbeatUploadAction,
} from "@/features/admin/content-video";
import { CourseTreeEditor, misconfiguredUploadCopy } from "./course-tree-editor";
import type { AdminCourseTree, NodeMutationResult } from "@/features/admin/content-node-core";

const mockCreateSection = vi.mocked(createSectionAction);
const mockCreateLesson = vi.mocked(createLessonAction);
const mockRename = vi.mocked(renameNodeAction);
const mockDelete = vi.mocked(deleteNodeAction);
const mockReorder = vi.mocked(reorderNodeAction);
const mockCreateVideo = vi.mocked(createVideoAction);
const mockRefreshStatus = vi.mocked(refreshStatusAction);
const mockMarkInterrupted = vi.mocked(markUploadInterruptedAction);
const mockHeartbeat = vi.mocked(heartbeatUploadAction);
const mockSetLessonPublished = vi.mocked(setLessonPublishedAction);
const mockSetCoursePublished = vi.mocked(setCoursePublishedAction);

const COURSE_ID = "course-1";

const TWO_SECTION_TREE: AdminCourseTree = {
  sections: [
    {
      id: "sec-1",
      title: "Section One",
      order: 1,
      lessons: [
        { id: "les-1", title: "Lesson A", order: 1, bunnyVideoId: null, bunnyStatus: null, durationSeconds: null, published: true },
        { id: "les-2", title: "Lesson B", order: 2, bunnyVideoId: null, bunnyStatus: null, durationSeconds: null, published: true },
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

// T4 — three top-level sections so a rapid ↓↓ on the first section has room
// to move twice (index 0 → 1 → 2) without hitting a boundary mid-sequence.
const THREE_SECTION_TREE: AdminCourseTree = {
  sections: [
    { id: "sec-1", title: "Section One", order: 1, lessons: [] },
    { id: "sec-2", title: "Section Two", order: 2, lessons: [] },
    { id: "sec-3", title: "Section Three", order: 3, lessons: [] },
  ],
};

function makeFile(name = "clip.mp4") {
  return new File(["fake-bytes"], name, { type: "video/mp4" });
}

beforeEach(() => {
  mockCreateSection.mockReset();
  mockCreateLesson.mockReset();
  mockRename.mockReset();
  mockDelete.mockReset();
  mockReorder.mockReset();
  mockRouterRefresh.mockReset();
  mockCreateVideo.mockReset();
  mockRefreshStatus.mockReset();
  mockMarkInterrupted.mockReset();
  mockMarkInterrupted.mockResolvedValue({ ok: true });
  mockHeartbeat.mockReset();
  mockHeartbeat.mockResolvedValue({ ok: true });
  mockTusStart.mockReset();
  mockCapturedTusOptions = [];
  mockSetLessonPublished.mockReset();
  mockSetCoursePublished.mockReset();
});

afterEach(() => {
  cleanup();
});

// F1 — pure helper backing the role-branched "misconfigured" upload copy.
// Tested directly (no render) so the role split is pinned independently of
// the upload-failure render path.
describe("misconfiguredUploadCopy", () => {
  it("gives an admin actionable credential-setup copy, not an 'ask an administrator' instruction", () => {
    const copy = misconfiguredUploadCopy(true);
    expect(copy).toMatch(/credentials|server settings/i);
    expect(copy).not.toMatch(/ask/i);
    expect(copy).not.toMatch(/administrator/i);
  });

  it("tells a non-admin to ask their platform administrator", () => {
    const copy = misconfiguredUploadCopy(false);
    expect(copy).toMatch(/ask/i);
    expect(copy).toMatch(/administrator/i);
  });

  it("gives admin and non-admin different copy, and neither is the old static string", () => {
    const adminCopy = misconfiguredUploadCopy(true);
    const nonAdminCopy = misconfiguredUploadCopy(false);
    expect(adminCopy).not.toEqual(nonAdminCopy);
    expect(adminCopy).not.toBe("Video service is not configured — contact an admin.");
    expect(nonAdminCopy).not.toBe("Video service is not configured — contact an admin.");
  });
});

describe("CourseTreeEditor", () => {
  it("renders sections and lessons in order", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Section One", "Section Two"]);

    expect(screen.getByText("Lesson A")).toBeInTheDocument();
    expect(screen.getByText("Lesson B")).toBeInTheDocument();
    expect(screen.getByText(/no lessons yet/i)).toBeInTheDocument();
  });

  // F7 — empty-tree guidance: a first-time author is told the section →
  // lesson → video structure, not just that the list is empty.
  it("shows the empty state when there are no sections", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);
    expect(screen.getByText(/no sections yet/i)).toBeInTheDocument();
    expect(screen.getByText(/sections hold lessons/i)).toBeInTheDocument();
  });

  it("hints at adding a lesson to hold a video when a section has no lessons", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);
    expect(screen.getByText(/no lessons yet/i)).toBeInTheDocument();
    expect(screen.getByText(/add a lesson/i)).toBeInTheDocument();
  });

  it("optimistically adds a section with the right args and does not refresh on success", async () => {
    mockCreateSection.mockResolvedValue({ ok: true, nodeId: "new-sec" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

    fireEvent.change(screen.getByLabelText(/new section title/i), {
      target: { value: "Intro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add section/i }));

    await waitFor(() =>
      expect(mockCreateSection).toHaveBeenCalledWith({ courseId: COURSE_ID, title: "Intro" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Intro" })).toBeInTheDocument(),
    );
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("optimistically adds a lesson under the right section and does not refresh on success", async () => {
    mockCreateLesson.mockResolvedValue({ ok: true, nodeId: "new-les" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    const lessonInput = screen.getByLabelText(/new lesson title for section one/i);
    fireEvent.change(lessonInput, { target: { value: "Lesson C" } });
    const lessonForm = lessonInput.closest("form");
    if (!lessonForm) throw new Error("expected the lesson input to be inside a form");
    fireEvent.click(within(lessonForm).getByRole("button", { name: /^add lesson$/i }));

    await waitFor(() =>
      expect(mockCreateLesson).toHaveBeenCalledWith({ sectionId: "sec-1", title: "Lesson C" }),
    );
    await waitFor(() => expect(screen.getByText("Lesson C")).toBeInTheDocument());
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("shows the new section optimistically and disables it until the create reconciles", async () => {
    let resolveCreate!: (value: { ok: true; nodeId: string }) => void;
    mockCreateSection.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

    fireEvent.change(screen.getByLabelText(/new section title/i), {
      target: { value: "Intro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add section/i }));

    await waitFor(() => expect(mockCreateSection).toHaveBeenCalled());

    // Optimistic: the row is already visible, but pending on its temp id
    // until reconciled — its own Rename control stays disabled.
    expect(screen.getByRole("heading", { name: "Intro" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /rename section intro/i })).toBeDisabled();

    await act(async () => {
      resolveCreate({ ok: true, nodeId: "sec-new" });
    });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /rename section intro/i })).toBeEnabled(),
    );
  });

  it("removes the optimistic section and refreshes when create is refused", async () => {
    mockCreateSection.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

    fireEvent.change(screen.getByLabelText(/new section title/i), {
      target: { value: "Intro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add section/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.queryByText("Intro")).not.toBeInTheDocument();
    // The typed title is restored to the input so a failed add isn't retyped.
    expect(screen.getByLabelText(/new section title/i)).toHaveValue("Intro");
    expect(mockRouterRefresh).toHaveBeenCalled();
  });

  it("renames a node via the inline form (optimistic — no refresh)", async () => {
    mockRename.mockResolvedValue({ ok: true });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    fireEvent.click(screen.getByRole("button", { name: /rename section section one/i }));
    const input = screen.getByLabelText(/rename section section one/i);
    fireEvent.change(input, { target: { value: "Section One Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(mockRename).toHaveBeenCalledWith({ nodeId: "sec-1", title: "Section One Renamed" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Section One Renamed" })).toBeInTheDocument(),
    );
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("reverts the title and refreshes when rename is refused", async () => {
    mockRename.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    fireEvent.click(screen.getByRole("button", { name: /rename section section one/i }));
    const input = screen.getByLabelText(/rename section section one/i);
    fireEvent.change(input, { target: { value: "Section One Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/courses you teach/i);
    expect(mockRouterRefresh).toHaveBeenCalled();

    // The inline edit form stays open on error (onOk, which would close it,
    // never fires); closing it reveals the underlying tree, which reverted.
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(screen.getByRole("heading", { name: "Section One" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Section One Renamed" })).not.toBeInTheDocument();
  });

  it("keeps a different node's rename button enabled while one rename is in flight", async () => {
    let resolveRename!: (value: { ok: true }) => void;
    mockRename.mockReturnValue(
      new Promise((resolve) => {
        resolveRename = resolve;
      }),
    );
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    fireEvent.click(screen.getByRole("button", { name: /rename section section one/i }));
    const input = screen.getByLabelText(/rename section section one/i);
    fireEvent.change(input, { target: { value: "Section One Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(mockRename).toHaveBeenCalled());

    // A different node's rename button (section two) stays enabled while
    // section one's rename is in flight — pending is per-node, not global.
    expect(
      screen.getByRole("button", { name: /rename section section two/i }),
    ).toBeEnabled();

    await act(async () => {
      resolveRename({ ok: true });
    });
  });

  it("deletes a node only after the confirm click (optimistic — no refresh)", async () => {
    mockDelete.mockResolvedValue({ ok: true });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    fireEvent.click(screen.getByRole("button", { name: /delete lesson lesson a/i }));
    expect(mockDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith({ nodeId: "les-1" }));
    await waitFor(() => expect(screen.queryByText("Lesson A")).not.toBeInTheDocument());
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("reverts a delete and refreshes when the delete action is refused", async () => {
    mockDelete.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    fireEvent.click(screen.getByRole("button", { name: /delete lesson lesson a/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByText("Lesson A")).toBeInTheDocument();
    expect(mockRouterRefresh).toHaveBeenCalled();
  });

  it("cancels a pending delete confirm without calling the action", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    fireEvent.click(screen.getByRole("button", { name: /delete lesson lesson a/i }));
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));

    expect(mockDelete).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /confirm delete/i })).not.toBeInTheDocument();
  });

  // Reads the top-level section titles in DOM order (h3 = section heading;
  // h2 is the "Course content" title, so level 3 isolates sections).
  function sectionOrder(): string[] {
    return screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent ?? "");
  }

  it("reorders a node optimistically with the correct direction (no refresh)", async () => {
    mockReorder.mockResolvedValue({ ok: true });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    fireEvent.click(screen.getByRole("button", { name: /move lesson lesson b up/i }));

    await waitFor(() =>
      expect(mockReorder).toHaveBeenCalledWith({ nodeId: "les-2", direction: "up" }),
    );
    // Success keeps the optimistic order — it does NOT pay a second round-trip.
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("drains rapid reorders one at a time, in order", async () => {
    // Deferred mock: resolve each reorder call by hand so we can prove the
    // 2nd write never fires before the 1st resolves.
    const deferreds: Array<(v: { ok: true }) => void> = [];
    mockReorder.mockImplementation(
      () => new Promise<{ ok: true }>((resolve) => deferreds.push(resolve)),
    );
    render(<CourseTreeEditor courseId={COURSE_ID} tree={THREE_SECTION_TREE} isAdmin={false} />);

    // Two rapid ↓ on Section One (index 0 → 1 → 2), both before any resolve.
    fireEvent.click(screen.getByRole("button", { name: /move section section one down/i }));
    fireEvent.click(screen.getByRole("button", { name: /move section section one down/i }));

    // Optimistic: both swaps already applied to the mirror.
    expect(sectionOrder()).toEqual(["Section Two", "Section Three", "Section One"]);
    // But only the FIRST write has fired — the 2nd is queued behind it.
    expect(mockReorder).toHaveBeenCalledTimes(1);
    expect(mockReorder).toHaveBeenNthCalledWith(1, { nodeId: "sec-1", direction: "down" });

    // Resolve the 1st write → the 2nd now fires.
    await act(async () => {
      deferreds[0]({ ok: true });
    });
    expect(mockReorder).toHaveBeenCalledTimes(2);
    expect(mockReorder).toHaveBeenNthCalledWith(2, { nodeId: "sec-1", direction: "down" });

    await act(async () => {
      deferreds[1]({ ok: true });
    });
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("halts the queue and reverts to server order when a mid-queue reorder is refused", async () => {
    const deferreds: Array<(v: NodeMutationResult) => void> = [];
    mockReorder.mockImplementation(
      () => new Promise<NodeMutationResult>((resolve) => deferreds.push(resolve)),
    );
    render(<CourseTreeEditor courseId={COURSE_ID} tree={THREE_SECTION_TREE} isAdmin={false} />);

    fireEvent.click(screen.getByRole("button", { name: /move section section one down/i }));
    fireEvent.click(screen.getByRole("button", { name: /move section section one down/i }));

    expect(mockReorder).toHaveBeenCalledTimes(1);

    // The 1st write is refused → the queue halts (2nd never fires), the mirror
    // reverts to the original server order, and a refresh reconciles truth.
    await act(async () => {
      deferreds[0]({ ok: false, reason: "not_owner" });
    });

    expect(mockReorder).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent(/courses you teach/i);
    expect(sectionOrder()).toEqual(["Section One", "Section Two", "Section Three"]);
    expect(mockRouterRefresh).toHaveBeenCalled();
  });

  it("disables up on the first sibling and down on the last sibling", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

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
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

    fireEvent.change(screen.getByLabelText(/new section title/i), {
      target: { value: "Intro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add section/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/courses you teach/i);
    // The optimistic row is reverted and, per D2, a refresh resyncs the
    // mirror from the server.
    expect(mockRouterRefresh).toHaveBeenCalled();
  });

  it("surfaces a fallback error when an action throws (does not hang pending)", async () => {
    mockCreateSection.mockRejectedValue(new Error("boom"));
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

    fireEvent.change(screen.getByLabelText(/new section title/i), {
      target: { value: "Intro" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add section/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(screen.queryByText("Intro")).not.toBeInTheDocument();

    // Not stuck pending forever: the draft was cleared optimistically on
    // submit, so typing a fresh title re-enables the button.
    fireEvent.change(screen.getByLabelText(/new section title/i), {
      target: { value: "Retry" },
    });
    expect(screen.getByRole("button", { name: /add section/i })).toBeEnabled();
    expect(mockRouterRefresh).toHaveBeenCalled();
  });

  it("keeps the delete confirm open when the delete action throws", async () => {
    mockDelete.mockRejectedValue(new Error("boom"));
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    fireEvent.click(screen.getByRole("button", { name: /delete lesson lesson a/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /confirm delete/i })).toBeInTheDocument();
  });

  describe("video upload (T8)", () => {
    it("isolates an in-flight upload to just its own lesson — other lessons and sections stay usable", async () => {
      const user = userEvent.setup();
      mockCreateVideo.mockResolvedValue({
        ok: true,
        guid: "g1",
        upload: {
          ok: true,
          endpoint: "https://video.bunnycdn.com/tusupload",
          libraryId: "L",
          guid: "g1",
          signature: "s",
          expiration: 123,
        },
      });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const inputA = screen.getByLabelText(/upload video for lesson a/i);
      const file = makeFile();
      await user.upload(inputA, file);

      await waitFor(() =>
        expect(mockCreateVideo).toHaveBeenCalledWith({ lessonId: "les-1", title: "Lesson A" }),
      );
      await waitFor(() => expect(mockCapturedTusOptions.length).toBe(1));

      act(() => {
        mockCapturedTusOptions[0].onProgress?.(50, 100);
      });

      expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
      expect(screen.getByText(/uploading 50%/i)).toBeInTheDocument();

      // Lesson B is untouched: its own upload input is still enabled.
      const inputB = screen.getByLabelText(/upload video for lesson b/i);
      expect(inputB).toBeEnabled();

      // The global tree is not frozen: with a non-empty title, add-section
      // is enabled — proving the upload never set the global `pending` flag
      // (a `pending`-disabled button would stay disabled regardless of title).
      fireEvent.change(screen.getByLabelText(/new section title/i), {
        target: { value: "Intro" },
      });
      expect(screen.getByRole("button", { name: /add section/i })).toBeEnabled();

      // Other lesson/section controls stay interactive too.
      expect(
        screen.getByRole("button", { name: /rename section section two/i }),
      ).toBeEnabled();
    });

    it("refreshes status and clears in-flight progress on upload success", async () => {
      mockCreateVideo.mockResolvedValue({
        ok: true,
        guid: "g1",
        upload: {
          ok: true,
          endpoint: "https://video.bunnycdn.com/tusupload",
          libraryId: "L",
          guid: "g1",
          signature: "s",
          expiration: 123,
        },
      });
      mockRefreshStatus.mockResolvedValue({ ok: true, status: "finished", durationSeconds: 42 });
      const user = userEvent.setup();
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const inputA = screen.getByLabelText(/upload video for lesson a/i);
      await user.upload(inputA, makeFile());

      await waitFor(() => expect(mockCapturedTusOptions.length).toBe(1));

      await act(async () => {
        await mockCapturedTusOptions[0].onSuccess?.();
      });

      await waitFor(() =>
        expect(mockRefreshStatus).toHaveBeenCalledWith({ lessonId: "les-1" }),
      );
      await waitFor(() => expect(mockRouterRefresh).toHaveBeenCalled());
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    });

    it("shows a persisted status badge and hides the upload input once a video is attached", () => {
      const tree: AdminCourseTree = {
        sections: [
          {
            id: "sec-1",
            title: "Section One",
            order: 1,
            lessons: [
              { id: "les-1", title: "Lesson A", order: 1, bunnyVideoId: "g", bunnyStatus: "finished", durationSeconds: null, published: true },
              { id: "les-2", title: "Lesson B", order: 2, bunnyVideoId: "g2", bunnyStatus: "uploading", durationSeconds: null, published: true },
            ],
          },
        ],
      };
      render(<CourseTreeEditor courseId={COURSE_ID} tree={tree} isAdmin={false} />);

      expect(screen.getByText(/video ready/i)).toBeInTheDocument();
      expect(screen.getByText(/uploading…/i)).toBeInTheDocument();
      expect(screen.queryByLabelText(/upload video for lesson a/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/upload video for lesson b/i)).not.toBeInTheDocument();
    });

    // Interrupted-upload recovery — best-effort persistence of the failure so
    // it survives a refresh, wired at both client failure points. Neither
    // path should ever block or alter the existing client-only error UI.
    it("fires markUploadInterruptedAction when the tus upload's onError fires, alongside the existing client error affordance", async () => {
      mockCreateVideo.mockResolvedValue({
        ok: true,
        guid: "g1",
        upload: {
          ok: true,
          endpoint: "https://video.bunnycdn.com/tusupload",
          libraryId: "L",
          guid: "g1",
          signature: "s",
          expiration: 123,
        },
      });
      const user = userEvent.setup();
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const inputA = screen.getByLabelText(/upload video for lesson a/i);
      await user.upload(inputA, makeFile());

      await waitFor(() => expect(mockCapturedTusOptions.length).toBe(1));

      await act(async () => {
        mockCapturedTusOptions[0].onError?.(new Error("boom"));
      });

      expect(screen.getByText(/upload failed\. retry\./i)).toBeInTheDocument();
      await waitFor(() =>
        expect(mockMarkInterrupted).toHaveBeenCalledWith({ lessonId: "les-1" }),
      );
    });

    it("fires markUploadInterruptedAction when createVideoAction resolves ok:false (mint failure)", async () => {
      mockCreateVideo.mockResolvedValue({ ok: false, reason: "misconfigured" });
      const user = userEvent.setup();
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const inputA = screen.getByLabelText(/upload video for lesson a/i);
      await user.upload(inputA, makeFile());

      await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
      expect(screen.getByRole("alert")).toHaveTextContent(/ask your platform administrator/i);
      await waitFor(() =>
        expect(mockMarkInterrupted).toHaveBeenCalledWith({ lessonId: "les-1" }),
      );
    });

    // F1 — the "misconfigured" upload failure is role-branched: an admin
    // viewer gets actionable setup copy (they can fix it themselves), a
    // non-admin teacher gets pointed at the administrator (the case covered
    // just above).
    it("shows admin-actionable copy (not the 'ask an administrator' copy) when isAdmin=true and createVideoAction reports misconfigured", async () => {
      mockCreateVideo.mockResolvedValue({ ok: false, reason: "misconfigured" });
      const user = userEvent.setup();
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={true} />);

      const inputA = screen.getByLabelText(/upload video for lesson a/i);
      await user.upload(inputA, makeFile());

      await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
      expect(screen.getByRole("alert")).toHaveTextContent(/server settings/i);
      expect(screen.getByRole("alert")).not.toHaveTextContent(/ask your platform administrator/i);
    });
  });

  // Interrupted-upload recovery — statusBadgeText label split: "uploading"
  // (client hasn't finished sending bytes yet, or the tab was closed mid-
  // upload) is now visually distinct from "processing" (Bunny is transcoding
  // a fully-received file), so an aborted upload no longer looks like a real
  // in-progress transcode.
  describe("status label split: uploading vs processing", () => {
    function treeWithStatus(bunnyStatus: string): AdminCourseTree {
      return {
        sections: [
          {
            id: "sec-1",
            title: "Section One",
            order: 1,
            lessons: [
              {
                id: "les-1",
                title: "Lesson A",
                order: 1,
                bunnyVideoId: "guid-1",
                bunnyStatus,
                durationSeconds: null,
                published: true,
              },
            ],
          },
        ],
      };
    }

    it("shows 'Uploading…' for a lesson with bunnyStatus: uploading", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("uploading")} isAdmin={false} />);
      expect(screen.getByText(/^uploading…$/i)).toBeInTheDocument();
    });

    it("shows 'Processing…' for a lesson with bunnyStatus: processing", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("processing")} isAdmin={false} />);
      expect(screen.getByText(/^processing…$/i)).toBeInTheDocument();
    });
  });

  // T5 (PR-3B) — the admin lesson row shows the video's duration (formatted
  // via the shared player/outline-core formatLessonDuration, same formatter
  // the student side already uses) when known, and nothing extra when it
  // isn't (no video yet, or a video whose duration hasn't been recorded).
  describe("lesson duration display (T5, PR-3B)", () => {
    it("shows the formatted duration for a lesson with a known durationSeconds", () => {
      const tree: AdminCourseTree = {
        sections: [
          {
            id: "sec-1",
            title: "Section One",
            order: 1,
            lessons: [
              {
                id: "les-1",
                title: "Lesson A",
                order: 1,
                bunnyVideoId: "g",
                bunnyStatus: "finished",
                durationSeconds: 125,
                published: true,
              },
            ],
          },
        ],
      };
      render(<CourseTreeEditor courseId={COURSE_ID} tree={tree} isAdmin={false} />);

      // 125s -> Math.round(125/60) = 2 -> "2 min" (formatLessonDuration).
      expect(screen.getByText("2 min")).toBeInTheDocument();
    });

    it("shows no duration label for a lesson with durationSeconds: null", () => {
      const tree: AdminCourseTree = {
        sections: [
          {
            id: "sec-1",
            title: "Section One",
            order: 1,
            lessons: [
              {
                id: "les-1",
                title: "Lesson A",
                order: 1,
                bunnyVideoId: null,
                bunnyStatus: null,
                durationSeconds: null,
                published: true,
              },
            ],
          },
        ],
      };
      render(<CourseTreeEditor courseId={COURSE_ID} tree={tree} isAdmin={false} />);

      expect(screen.queryByText(/min/i)).not.toBeInTheDocument();
    });
  });

  // T2 (PR-3B) — an `errored` lesson (a video was attached but Bunny/the
  // upload ultimately failed, with no in-flight `uploads[lesson.id]` entry —
  // e.g. after a page reload past the failed session) must be surfaced
  // distinctly from the plain processing/finished cases, AND offer a way to
  // recover without deleting + re-adding the lesson. Mirrors the existing
  // upload.phase === "error" branch's role="alert" + Retry-label shape.
  describe("errored video status surfacing (T2, PR-3B)", () => {
    function treeWithStatus(bunnyStatus: string | null): AdminCourseTree {
      return {
        sections: [
          {
            id: "sec-1",
            title: "Section One",
            order: 1,
            lessons: [
              {
                id: "les-1",
                title: "Lesson A",
                order: 1,
                bunnyVideoId: "guid-1",
                bunnyStatus,
                durationSeconds: null,
                published: true,
              },
            ],
          },
        ],
      };
    }

    it("shows the failure message as an alert for an errored lesson, unlike a processing lesson's plain status", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("errored")} isAdmin={false} />);
      expect(screen.getByRole("alert")).toHaveTextContent(/upload failed/i);

      cleanup();

      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("processing")} isAdmin={false} />);
      expect(screen.getByText(/processing…/i)).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("wires the re-upload input on an errored lesson to createVideoAction", async () => {
      mockCreateVideo.mockResolvedValue({ ok: false, reason: "bunny_error" });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("errored")} isAdmin={false} />);

      const input = screen.getByLabelText(/re-upload video for lesson a/i);
      fireEvent.change(input, { target: { files: [makeFile()] } });

      await waitFor(() =>
        expect(mockCreateVideo).toHaveBeenCalledWith({ lessonId: "les-1", title: "Lesson A" }),
      );
    });

    it("does not surface an alert or re-upload input for a finished lesson", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("finished")} isAdmin={false} />);
      expect(screen.getByText(/video ready/i)).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/re-upload video for lesson a/i)).not.toBeInTheDocument();
    });
  });

  // T1 (PR-3B) — recurring auto-poll for non-terminal (uploading/processing)
  // lessons. Uses fake timers scoped to this describe block only — the rest
  // of the file relies on userEvent/real timers, so we deliberately avoid
  // userEvent here and drive everything with fireEvent + direct render, per
  // the task brief. Each test flushes the async refreshStatusAction .then
  // via `vi.advanceTimersByTimeAsync` wrapped in `act` so the resulting
  // setTree has landed before assertions run.
  describe("video status auto-poll (PR-3B T1)", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function treeWithLesson(bunnyStatus: string | null, bunnyVideoId: string | null = "guid-1"): AdminCourseTree {
      return {
        sections: [
          {
            id: "sec-1",
            title: "Section One",
            order: 1,
            lessons: [
              {
                id: "les-1",
                title: "Lesson A",
                order: 1,
                bunnyVideoId,
                bunnyStatus,
                durationSeconds: null,
                published: true,
              },
            ],
          },
        ],
      };
    }

    it("polls refreshStatusAction on a ~5s interval while a lesson is processing", async () => {
      mockRefreshStatus.mockResolvedValue({ ok: true, status: "processing", durationSeconds: null });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithLesson("processing")} isAdmin={false} />);

      expect(mockRefreshStatus).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });

      expect(mockRefreshStatus).toHaveBeenCalledWith({ lessonId: "les-1" });
    });

    it("stops polling once the lesson reaches a terminal status", async () => {
      mockRefreshStatus.mockResolvedValue({ ok: true, status: "processing", durationSeconds: null });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithLesson("processing")} isAdmin={false} />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(mockRefreshStatus).toHaveBeenCalledTimes(1);

      // Flip the mock to terminal and let the next tick apply it.
      mockRefreshStatus.mockResolvedValue({ ok: true, status: "finished", durationSeconds: 12 });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(mockRefreshStatus).toHaveBeenCalledTimes(2);
      expect(screen.getByText(/video ready/i)).toBeInTheDocument();

      // One more interval — no further calls, since the lesson is now terminal.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(mockRefreshStatus).toHaveBeenCalledTimes(2);
    });

    it("never polls when every videoed lesson is already terminal on mount", async () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithLesson("finished")} isAdmin={false} />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(20000);
      });

      expect(mockRefreshStatus).not.toHaveBeenCalled();
    });

    it("clears the interval on unmount so no further calls fire", async () => {
      mockRefreshStatus.mockResolvedValue({ ok: true, status: "processing", durationSeconds: null });
      const { unmount } = render(
        <CourseTreeEditor courseId={COURSE_ID} tree={treeWithLesson("processing")} isAdmin={false} />,
      );

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(mockRefreshStatus).toHaveBeenCalledTimes(1);

      unmount();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(20000);
      });
      expect(mockRefreshStatus).toHaveBeenCalledTimes(1);
    });

    it("announces video status via a polite live region", async () => {
      mockRefreshStatus.mockResolvedValue({ ok: true, status: "processing", durationSeconds: null });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithLesson("processing")} isAdmin={false} />);

      const processingRegion = screen.getByText("Processing…").closest('[role="status"]');
      expect(processingRegion).toBeTruthy();
      expect(processingRegion).toHaveAttribute("aria-live", "polite");

      mockRefreshStatus.mockResolvedValue({ ok: true, status: "finished", durationSeconds: 12 });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });

      const readyRegion = screen.getByText("Video ready").closest('[role="status"]');
      expect(readyRegion).toBeTruthy();
      expect(readyRegion).toHaveAttribute("aria-live", "polite");
    });
  });

  // Layer 3 — 30s client heartbeat. Keeps the server-side upload liveness
  // deadline alive while a tus upload is actively running in THIS tab.
  // SAFETY-CRITICAL: keyed strictly on the client-local `uploads[id].phase
  // === "uploading"`, never on the mirror's bunnyStatus — a tab merely
  // viewing a lesson another tab/session is uploading must never beat it
  // (that would keep a dead upload's deadline alive forever). Uses fake
  // timers scoped to this describe block, mirroring the 5s auto-poll tests
  // above.
  describe("upload liveness heartbeat (Layer 3)", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    async function startUpload(title: string) {
      mockCreateVideo.mockResolvedValue({
        ok: true,
        guid: "g1",
        upload: {
          ok: true,
          endpoint: "https://video.bunnycdn.com/tusupload",
          libraryId: "L",
          guid: "g1",
          signature: "s",
          expiration: 123,
        },
      });
      const file = makeFile();
      const input = screen.getByLabelText(new RegExp(`upload video for ${title}`, "i"));
      await act(async () => {
        fireEvent.change(input, { target: { files: [file] } });
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(mockCapturedTusOptions.length).toBeGreaterThan(0);
      const opts = mockCapturedTusOptions[mockCapturedTusOptions.length - 1];
      act(() => {
        opts.onProgress?.(10, 100);
      });
      return opts;
    }

    it("beats an actively-uploading lesson every 30s", async () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);
      await startUpload("lesson a");

      expect(mockHeartbeat).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });
      expect(mockHeartbeat).toHaveBeenCalledTimes(1);
      expect(mockHeartbeat).toHaveBeenCalledWith({ lessonId: "les-1" });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });
      expect(mockHeartbeat).toHaveBeenCalledTimes(2);
    });

    it("never beats a lesson that is merely viewed (mirror uploading, no local upload)", async () => {
      const tree: AdminCourseTree = {
        sections: [
          {
            id: "sec-1",
            title: "Section One",
            order: 1,
            lessons: [
              {
                id: "les-1",
                title: "Lesson A",
                order: 1,
                bunnyVideoId: "guid-1",
                bunnyStatus: "uploading",
                durationSeconds: null,
                published: true,
              },
            ],
          },
        ],
      };
      mockRefreshStatus.mockResolvedValue({ ok: true, status: "uploading", durationSeconds: null });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={tree} isAdmin={false} />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(90000);
      });

      expect(mockHeartbeat).not.toHaveBeenCalled();
    });

    it("stops beating once the upload goes terminal (onSuccess)", async () => {
      mockRefreshStatus.mockResolvedValue({ ok: true, status: "finished", durationSeconds: 10 });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);
      const opts = await startUpload("lesson a");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });
      expect(mockHeartbeat).toHaveBeenCalledTimes(1);

      await act(async () => {
        await opts.onSuccess?.();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60000);
      });
      expect(mockHeartbeat).toHaveBeenCalledTimes(1);
    });

    it("stops beating once the upload errors (onError)", async () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);
      const opts = await startUpload("lesson a");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });
      expect(mockHeartbeat).toHaveBeenCalledTimes(1);

      await act(async () => {
        opts.onError?.(new Error("boom"));
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60000);
      });
      expect(mockHeartbeat).toHaveBeenCalledTimes(1);
    });

    it("stops beating on unmount", async () => {
      const { unmount } = render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);
      await startUpload("lesson a");

      unmount();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60000);
      });
      expect(mockHeartbeat).not.toHaveBeenCalled();
    });
  });

  // Responsive hardening — the 360px sweep found zero page-level overflow,
  // but seed titles are short, so a long UNBROKEN title (no spaces to wrap
  // on) was never exercised. Titles must WRAP (min-w-0 + break-words), not
  // truncate, and the button cluster must be free to drop below the title
  // (flex-wrap) rather than force horizontal scroll. jsdom can't measure
  // actual layout, so these are structural class assertions pinning intent.
  describe("responsive row hardening (long titles wrap, button rows can stack)", () => {
    const LONG_TITLE = "A".repeat(180);

    function treeWithLongTitles(): AdminCourseTree {
      return {
        sections: [
          {
            id: "sec-1",
            title: LONG_TITLE,
            order: 1,
            lessons: [
              {
                id: "les-1",
                title: LONG_TITLE,
                order: 1,
                bunnyVideoId: null,
                bunnyStatus: null,
                durationSeconds: null,
                published: true,
              },
            ],
          },
        ],
      };
    }

    it("wraps a long section title and lets its header row stack", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithLongTitles()} isAdmin={false} />);

      const sectionHeading = screen.getByRole("heading", { level: 3, name: LONG_TITLE });
      expect(sectionHeading).toHaveClass("break-words", "min-w-0");

      const sectionHeaderRow = sectionHeading.closest(".justify-between");
      expect(sectionHeaderRow).toHaveClass("flex-wrap");
    });

    it("wraps a long lesson title and lets its row stack", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithLongTitles()} isAdmin={false} />);

      const lessonTitle = screen.getByText(LONG_TITLE, { selector: "span" });
      expect(lessonTitle).toHaveClass("break-words", "min-w-0");

      const lessonRow = lessonTitle.closest(".justify-between");
      expect(lessonRow).toHaveClass("flex-wrap");
    });
  });

  // T6 (PR-B) — per-lesson "Edit chapters" entry. Shown as an enabled link
  // (with the right href) only when the lesson has a finished video; otherwise
  // a disabled button with a reason tooltip (you can't author chapters against
  // a video that isn't ready — mirrors the page's not-ready guard).
  describe("edit-chapters entry (T6)", () => {
    function treeWith(bunnyVideoId: string | null, bunnyStatus: string | null): AdminCourseTree {
      return {
        sections: [
          {
            id: "sec-1",
            title: "Section One",
            order: 1,
            lessons: [
              { id: "les-1", title: "Lesson A", order: 1, bunnyVideoId, bunnyStatus, durationSeconds: null, published: true },
            ],
          },
        ],
      };
    }

    it("renders an enabled link with the chapters href when the video is finished", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWith("guid-1", "finished")} isAdmin={false} />);

      const link = screen.getByRole("link", { name: /edit chapters for lesson a/i });
      expect(link).toHaveAttribute(
        "href",
        `/admin/courses/${COURSE_ID}/lessons/les-1/chapters`,
      );
    });

    it("renders a disabled button (with reason) when the video is not finished", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWith("guid-1", "processing")} isAdmin={false} />);

      expect(screen.queryByRole("link", { name: /edit chapters for lesson a/i })).not.toBeInTheDocument();
      const button = screen.getByRole("button", { name: /edit chapters for lesson a/i });
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute("title", "Upload a video first");
    });

    it("renders a disabled button when the lesson has no video at all", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWith(null, null)} isAdmin={false} />);

      const button = screen.getByRole("button", { name: /edit chapters for lesson a/i });
      expect(button).toBeDisabled();
    });
  });

  // M1 — the reorder/Rename/Delete action cluster's gap was widened from
  // gap-1 to gap-2 so the destructive Delete button (now a larger touch
  // target per H6) is harder to mis-tap next to Rename/reorder.
  describe("action cluster spacing (M1)", () => {
    it("uses gap-2 on the section action cluster", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const deleteButton = screen.getByRole("button", { name: /delete section section one/i });
      expect(deleteButton.closest("div")).toHaveClass("gap-2");
    });

    it("uses gap-2 on the lesson action cluster", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const deleteButton = screen.getByRole("button", { name: /delete lesson lesson a/i });
      expect(deleteButton.closest("div")).toHaveClass("gap-2");
    });
  });

  // F11 — per-lesson publish/draft. A "Draft" badge on unpublished lessons,
  // plus a Publish/Unpublish toggle wired through the same optimistic
  // runMutation idiom as rename/delete (instant flip, revert+alert+refresh on
  // refusal or throw), with an inline role="status" confirmation on success.
  describe("lesson publish/draft toggle (F11)", () => {
    function treeWithPublished(published: boolean): AdminCourseTree {
      return {
        sections: [
          {
            id: "sec-1",
            title: "Section One",
            order: 1,
            lessons: [
              {
                id: "les-1",
                title: "Lesson A",
                order: 1,
                bunnyVideoId: null,
                bunnyStatus: null,
                durationSeconds: null,
                published,
              },
            ],
          },
        ],
      };
    }

    it("shows a Draft badge for an unpublished lesson, not for a published one", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(false)} isAdmin={false} />);
      expect(screen.getByText(/^draft$/i)).toBeInTheDocument();

      cleanup();

      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(true)} isAdmin={false} />);
      expect(screen.queryByText(/^draft$/i)).not.toBeInTheDocument();
    });

    it("shows an Unpublish control for a published lesson and a Publish control for a draft lesson", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(true)} isAdmin={false} />);
      expect(screen.getByRole("button", { name: /unpublish lesson lesson a/i })).toBeInTheDocument();

      cleanup();

      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(false)} isAdmin={false} />);
      expect(screen.getByRole("button", { name: /publish lesson lesson a/i })).toBeInTheDocument();
    });

    it("optimistically unpublishes a lesson, calls the action, and shows an inline status confirmation (no refresh)", async () => {
      mockSetLessonPublished.mockResolvedValue({ ok: true });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(true)} isAdmin={false} />);

      fireEvent.click(screen.getByRole("button", { name: /unpublish lesson lesson a/i }));

      // Optimistic: the Draft badge appears immediately.
      expect(screen.getByText(/^draft$/i)).toBeInTheDocument();

      await waitFor(() =>
        expect(mockSetLessonPublished).toHaveBeenCalledWith({ lessonId: "les-1", published: false }),
      );
      await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
      expect(mockRouterRefresh).not.toHaveBeenCalled();
      // The control now flips to "Publish" now that the lesson is a draft.
      expect(screen.getByRole("button", { name: /publish lesson lesson a/i })).toBeInTheDocument();
    });

    it("optimistically republishes a lesson and calls the action with published:true", async () => {
      mockSetLessonPublished.mockResolvedValue({ ok: true });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(false)} isAdmin={false} />);

      fireEvent.click(screen.getByRole("button", { name: /publish lesson lesson a/i }));

      await waitFor(() =>
        expect(mockSetLessonPublished).toHaveBeenCalledWith({ lessonId: "les-1", published: true }),
      );
      await waitFor(() => expect(screen.queryByText(/^draft$/i)).not.toBeInTheDocument());
    });

    it("reverts and refreshes when the toggle is refused", async () => {
      mockSetLessonPublished.mockResolvedValue({ ok: false, reason: "not_owner" });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(true)} isAdmin={false} />);

      fireEvent.click(screen.getByRole("button", { name: /unpublish lesson lesson a/i }));

      await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
      expect(screen.queryByText(/^draft$/i)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /unpublish lesson lesson a/i })).toBeInTheDocument();
      expect(mockRouterRefresh).toHaveBeenCalled();
    });
  });

  // F11 — course-level publish/draft. A clear "Draft" indicator in the header
  // when unpublished, plus a Publish/Unpublish control wired the same way as
  // the per-lesson toggle (optimistic flip, revert+alert+refresh on refusal
  // or throw, inline role="status" confirmation on success).
  describe("course-level publish/draft toggle (F11)", () => {
    it("shows a draft indicator in the header when coursePublished is false, not when true", () => {
      render(
        <CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} coursePublished={false} />,
      );
      expect(screen.getByText(/draft.*not visible to students/i)).toBeInTheDocument();

      cleanup();

      render(
        <CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} coursePublished={true} />,
      );
      expect(screen.queryByText(/draft.*not visible to students/i)).not.toBeInTheDocument();
    });

    it("shows an Unpublish course control when published, a Publish course control when draft", () => {
      render(
        <CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} coursePublished={true} />,
      );
      expect(screen.getByRole("button", { name: /unpublish course/i })).toBeInTheDocument();

      cleanup();

      render(
        <CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} coursePublished={false} />,
      );
      expect(screen.getByRole("button", { name: /publish course/i })).toBeInTheDocument();
    });

    it("optimistically unpublishes the course, calls the action with the right args, and shows an inline status confirmation (no refresh)", async () => {
      mockSetCoursePublished.mockResolvedValue({ ok: true });
      render(
        <CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} coursePublished={true} />,
      );

      fireEvent.click(screen.getByRole("button", { name: /unpublish course/i }));

      expect(screen.getByText(/draft.*not visible to students/i)).toBeInTheDocument();

      await waitFor(() =>
        expect(mockSetCoursePublished).toHaveBeenCalledWith({ courseId: COURSE_ID, published: false }),
      );
      await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
      expect(mockRouterRefresh).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: /publish course/i })).toBeInTheDocument();
    });

    it("reverts and refreshes when the course toggle is refused", async () => {
      mockSetCoursePublished.mockResolvedValue({ ok: false, reason: "not_owner" });
      render(
        <CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} coursePublished={true} />,
      );

      fireEvent.click(screen.getByRole("button", { name: /unpublish course/i }));

      await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
      expect(screen.queryByText(/draft.*not visible to students/i)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /unpublish course/i })).toBeInTheDocument();
      expect(mockRouterRefresh).toHaveBeenCalled();
    });

    it("defaults to published (no draft indicator, Unpublish control) when coursePublished is omitted", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);
      expect(screen.queryByText(/draft.*not visible to students/i)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /unpublish course/i })).toBeInTheDocument();
    });
  });

  // F8 — the Retry/Re-upload/Add-video file-picker labels are promoted from
  // a plain text-link (`underline`) to an outline-button style
  // (`buttonVariants({ variant: "outline", size: "sm" })`), matching the
  // "Edit chapters" link's outline-button treatment (course-tree-editor.tsx
  // ~L991). Assert on two stable class tokens from that variant/size pair
  // (`border-border` — the outline variant's border color, `h-8` — the "sm"
  // size's fixed height) rather than the whole brittle class string, and
  // assert `underline` is gone. Each label must still directly wrap its
  // `<input type="file">` — that's what keeps the native no-JS file picker
  // working.
  describe("outline-button styling for file-picker labels (F8)", () => {
    function labelFor(input: HTMLElement): HTMLLabelElement {
      const label = input.closest("label");
      if (!label) throw new Error("expected the file input to be wrapped in a <label>");
      return label;
    }

    it("styles the 'Add video' label (no video yet) as an outline button, not an underlined link", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const input = screen.getByLabelText(/upload video for lesson a/i);
      const label = labelFor(input);

      expect(label).toHaveClass("border-border", "h-8");
      expect(label).not.toHaveClass("underline");
    });

    it("styles the 'Re-upload' label (errored bunnyStatus, no in-flight upload) as an outline button", () => {
      const tree: AdminCourseTree = {
        sections: [
          {
            id: "sec-1",
            title: "Section One",
            order: 1,
            lessons: [
              {
                id: "les-1",
                title: "Lesson A",
                order: 1,
                bunnyVideoId: "guid-1",
                bunnyStatus: "errored",
                durationSeconds: null,
                published: true,
              },
            ],
          },
        ],
      };
      render(<CourseTreeEditor courseId={COURSE_ID} tree={tree} isAdmin={false} />);

      const input = screen.getByLabelText(/re-upload video for lesson a/i);
      const label = labelFor(input);

      expect(label).toHaveClass("border-border", "h-8");
      expect(label).not.toHaveClass("underline");
    });

    it("styles the 'Retry' label (in-flight tus upload failure) as an outline button", async () => {
      mockCreateVideo.mockResolvedValue({
        ok: true,
        guid: "g1",
        upload: {
          ok: true,
          endpoint: "https://video.bunnycdn.com/tusupload",
          libraryId: "L",
          guid: "g1",
          signature: "s",
          expiration: 123,
        },
      });
      const user = userEvent.setup();
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const inputA = screen.getByLabelText(/upload video for lesson a/i);
      await user.upload(inputA, makeFile());

      await waitFor(() => expect(mockCapturedTusOptions.length).toBe(1));

      await act(async () => {
        mockCapturedTusOptions[0].onError?.(new Error("boom"));
      });

      expect(screen.getByText(/upload failed\. retry\./i)).toBeInTheDocument();
      const retryInput = screen.getByLabelText(/upload video for lesson a/i);
      const label = labelFor(retryInput);

      expect(label).toHaveClass("border-border", "h-8");
      expect(label).not.toHaveClass("underline");
    });
  });
});
