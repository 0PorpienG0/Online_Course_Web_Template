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
// V4 row anatomy (tree-row-v4-grilled-decisions / -refinements memories) —
// promoted from the kit board: rename/publish/delete now live behind a
// per-row KebabMenu instead of always-visible buttons, and each section is
// wrapped in a whole-band-clickable SectionCollapse. Tests that used to
// click an always-visible Rename/Delete/Publish button now open the row's
// kebab first (`openSectionKebab`/`openLessonKebab` below), matching the
// interaction idiom already demonstrated in
// kit/tree-row/_variants/tree-row-variants.test.tsx's "v4 ..." describe
// block. The rename/confirm-delete FORMS themselves are unchanged (still
// English copy/aria — "reuse the existing rename-form JSX exactly as
// today"); only the Thai copy-builder-driven TRIGGERS that open them moved.
//
// T8 — per-lesson video upload (TUS). content-video.ts's server actions and
// tus-js-client are both mocked; the tus mock captures the options object
// passed to `new tus.Upload(file, opts)` so the test can manually fire
// opts.onProgress/opts.onSuccess without a real network upload. The critical
// property under test is STATE ISOLATION: an in-flight upload for one lesson
// must never disable any other lesson's controls, any other section, or the
// add-section form (the upload path never touches the global `pending`).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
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
import {
  addLessonRowLabel,
  addSectionRowLabel,
  lessonDeleteLabel,
  lessonKebabLabel,
  lessonMoveDownLabel,
  lessonMoveUpLabel,
  lessonEditChaptersLabel,
  lessonPublishLabel,
  lessonRenameLabel,
  reuploadVideoLabel,
  sectionCollapseLabel,
  sectionDeleteLabel,
  sectionKebabLabel,
  sectionMoveDownLabel,
  sectionMoveUpLabel,
  sectionRenameLabel,
  sectionUnpublishLabel,
  uploadVideoLabel,
} from "./course-tree-row";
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

// V4 row anatomy — rename/publish/delete live behind a per-row kebab. Open
// it before querying the menu item, mirroring the kit board's v4 test idiom.
function openSectionKebab(title: string) {
  fireEvent.click(screen.getByLabelText(sectionKebabLabel(title)));
}
function openLessonKebab(title: string) {
  fireEvent.click(screen.getByLabelText(lessonKebabLabel(title)));
}

// 3b — "Add row" draft flow helpers. Clicking an AddRowButton inserts a
// draft node with an EMPTY title into the tree mirror, which renders through
// the SAME rename-form JSX a real rename uses — so the draft's title Input
// carries the aria-label `Rename section ${title}` / `Rename lesson ${title}`
// with `title` still "". RTL's default text normalizer trims whitespace, so
// that collapses to the exact strings below regardless of the trailing
// space in the template literal.
const DRAFT_SECTION_INPUT_LABEL = "Rename section";
const DRAFT_LESSON_INPUT_LABEL = "Rename lesson";

function startSectionDraft(title: string) {
  fireEvent.click(screen.getByRole("button", { name: addSectionRowLabel() }));
  fireEvent.change(screen.getByLabelText(DRAFT_SECTION_INPUT_LABEL), { target: { value: title } });
}

function startLessonDraft(sectionTitle: string, title: string) {
  fireEvent.click(screen.getByRole("button", { name: addLessonRowLabel(sectionTitle) }));
  fireEvent.change(screen.getByLabelText(DRAFT_LESSON_INPUT_LABEL), { target: { value: title } });
}

function saveDraft() {
  fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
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

  it("saves a section draft via createSectionAction and does not refresh on success", async () => {
    mockCreateSection.mockResolvedValue({ ok: true, nodeId: "new-sec" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

    startSectionDraft("Intro");
    saveDraft();

    await waitFor(() =>
      expect(mockCreateSection).toHaveBeenCalledWith({ courseId: COURSE_ID, title: "Intro" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Intro" })).toBeInTheDocument(),
    );
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("saves a lesson draft under the right section via createLessonAction and does not refresh on success", async () => {
    mockCreateLesson.mockResolvedValue({ ok: true, nodeId: "new-les" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    startLessonDraft("Section One", "Lesson C");
    saveDraft();

    await waitFor(() =>
      expect(mockCreateLesson).toHaveBeenCalledWith({ sectionId: "sec-1", title: "Lesson C" }),
    );
    await waitFor(() => expect(screen.getByText("Lesson C")).toBeInTheDocument());
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("does not call createSectionAction merely from clicking Add row — only Save fires the server call", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

    startSectionDraft("Intro");

    expect(mockCreateSection).not.toHaveBeenCalled();
  });

  it("disables the draft's own Save button while its create is pending, then reconciles to the real row with an enabled kebab", async () => {
    let resolveCreate!: (value: { ok: true; nodeId: string }) => void;
    mockCreateSection.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

    startSectionDraft("Intro");
    saveDraft();

    await waitFor(() => expect(mockCreateSection).toHaveBeenCalled());

    // Still mid-flight: the rename-form branch is still showing (editing
    // only clears onOk), and its own Save is pending-gated.
    expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled();

    await act(async () => {
      resolveCreate({ ok: true, nodeId: "sec-new" });
    });

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Intro" })).toBeInTheDocument(),
    );
    expect(screen.getByLabelText(sectionKebabLabel("Intro"))).toBeEnabled();
  });

  it("shows the error copy and does NOT refresh when a draft create is refused (a refresh would wipe the unsaved title)", async () => {
    mockCreateSection.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

    startSectionDraft("Intro");
    saveDraft();

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/courses you teach/i);
    // The draft + typed title survive the refusal, still editable in place —
    // unlike the old optimistic-create path, this must NOT refresh: a
    // refresh would let the D2 resync effect replace the whole local mirror
    // with server truth, and a draft never existed server-side.
    expect(screen.getByLabelText(DRAFT_SECTION_INPUT_LABEL)).toHaveValue("Intro");
    expect(screen.getByRole("button", { name: /^save$/i })).toBeInTheDocument();
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("renames a node via the inline form, opened from the kebab menu (optimistic — no refresh)", async () => {
    mockRename.mockResolvedValue({ ok: true });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    openSectionKebab("Section One");
    fireEvent.click(screen.getByRole("menuitem", { name: sectionRenameLabel("Section One") }));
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

    openSectionKebab("Section One");
    fireEvent.click(screen.getByRole("menuitem", { name: sectionRenameLabel("Section One") }));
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

  it("keeps a different node's kebab menu enabled while one rename is in flight", async () => {
    let resolveRename!: (value: { ok: true }) => void;
    mockRename.mockReturnValue(
      new Promise((resolve) => {
        resolveRename = resolve;
      }),
    );
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    openSectionKebab("Section One");
    fireEvent.click(screen.getByRole("menuitem", { name: sectionRenameLabel("Section One") }));
    const input = screen.getByLabelText(/rename section section one/i);
    fireEvent.change(input, { target: { value: "Section One Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(mockRename).toHaveBeenCalled());

    // A different node's kebab (section two) stays enabled while section
    // one's rename is in flight — pending is per-node, not global.
    expect(screen.getByLabelText(sectionKebabLabel("Section Two"))).toBeEnabled();

    await act(async () => {
      resolveRename({ ok: true });
    });
  });

  // Regression: Add row and rename used to share the single `editing` slot
  // with no guard, so starting a draft elsewhere silently clobbered an
  // in-progress REAL rename (typed-but-unsaved title just vanished, no
  // warning). Add row must be disabled — not silently discard — while a
  // real rename is in progress anywhere in the tree.
  it("disables Add row (does not clobber the typed title) while a real rename is in progress elsewhere", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    openSectionKebab("Section One");
    fireEvent.click(screen.getByRole("menuitem", { name: sectionRenameLabel("Section One") }));
    const input = screen.getByLabelText(/rename section section one/i);
    fireEvent.change(input, { target: { value: "Section One WIP" } });

    const addLessonUnderTwo = screen.getByRole("button", { name: addLessonRowLabel("Section Two") });
    expect(addLessonUnderTwo).toBeDisabled();
    fireEvent.click(addLessonUnderTwo);

    // The in-progress rename must survive a click that can't do anything.
    expect(screen.getByLabelText(/rename section section one/i)).toHaveValue("Section One WIP");
    expect(screen.queryByLabelText(DRAFT_LESSON_INPUT_LABEL)).not.toBeInTheDocument();

    const addSection = screen.getByRole("button", { name: addSectionRowLabel() });
    expect(addSection).toBeDisabled();
  });

  it("deletes a node only after the confirm click, opened from the kebab menu (optimistic — no refresh)", async () => {
    mockDelete.mockResolvedValue({ ok: true });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    openLessonKebab("Lesson A");
    fireEvent.click(screen.getByRole("menuitem", { name: lessonDeleteLabel("Lesson A") }));
    expect(mockDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith({ nodeId: "les-1" }));
    await waitFor(() => expect(screen.queryByText("Lesson A")).not.toBeInTheDocument());
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("reverts a delete and refreshes when the delete action is refused", async () => {
    mockDelete.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    openLessonKebab("Lesson A");
    fireEvent.click(screen.getByRole("menuitem", { name: lessonDeleteLabel("Lesson A") }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByText("Lesson A")).toBeInTheDocument();
    expect(mockRouterRefresh).toHaveBeenCalled();
  });

  it("cancels a pending delete confirm without calling the action", () => {
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    openLessonKebab("Lesson A");
    fireEvent.click(screen.getByRole("menuitem", { name: lessonDeleteLabel("Lesson A") }));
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

    fireEvent.click(screen.getByLabelText(lessonMoveUpLabel("Lesson B")));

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
    fireEvent.click(screen.getByLabelText(sectionMoveDownLabel("Section One")));
    fireEvent.click(screen.getByLabelText(sectionMoveDownLabel("Section One")));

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

    fireEvent.click(screen.getByLabelText(sectionMoveDownLabel("Section One")));
    fireEvent.click(screen.getByLabelText(sectionMoveDownLabel("Section One")));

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

    expect(screen.getByLabelText(sectionMoveUpLabel("Section One"))).toBeDisabled();
    expect(screen.getByLabelText(sectionMoveDownLabel("Section Two"))).toBeDisabled();
    expect(screen.getByLabelText(lessonMoveUpLabel("Lesson A"))).toBeDisabled();
    expect(screen.getByLabelText(lessonMoveDownLabel("Lesson B"))).toBeDisabled();

    // The non-edge ends stay enabled.
    expect(screen.getByLabelText(sectionMoveDownLabel("Section One"))).toBeEnabled();
    expect(screen.getByLabelText(lessonMoveDownLabel("Lesson A"))).toBeEnabled();
  });

  it("surfaces a fallback error when a draft create throws, without refreshing, and preserves the typed title so the user can just retry", async () => {
    mockCreateSection.mockRejectedValue(new Error("boom"));
    render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

    startSectionDraft("Intro");
    saveDraft();

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/try saving again/i);

    // Not stuck pending forever: the create's `finally` clears pendingNodes,
    // so Save re-enables — and the typed title is exactly as left, because
    // (unlike the old optimistic-create path) this must NOT refresh: a
    // refresh would let the D2 resync effect wipe the mirror (and the
    // in-progress draft) out from under the user before they can retry.
    expect(screen.getByLabelText(DRAFT_SECTION_INPUT_LABEL)).toHaveValue("Intro");
    expect(screen.getByRole("button", { name: /^save$/i })).toBeEnabled();
    expect(mockRouterRefresh).not.toHaveBeenCalled();
  });

  it("keeps the delete confirm open when the delete action throws", async () => {
    mockDelete.mockRejectedValue(new Error("boom"));
    render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

    openLessonKebab("Lesson A");
    fireEvent.click(screen.getByRole("menuitem", { name: lessonDeleteLabel("Lesson A") }));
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

      const inputA = screen.getByLabelText(uploadVideoLabel("Lesson A"));
      const file = makeFile();
      await user.upload(inputA, file);

      await waitFor(() =>
        expect(mockCreateVideo).toHaveBeenCalledWith({ lessonId: "les-1", title: "Lesson A" }),
      );
      await waitFor(() => expect(mockCapturedTusOptions.length).toBe(1));

      act(() => {
        mockCapturedTusOptions[0].onProgress?.(50, 100);
      });

      const bar = screen.getByRole("progressbar");
      expect(bar).toHaveAttribute("aria-valuenow", "50");
      expect(bar.parentElement).toHaveTextContent("กำลังอัปโหลด 50%");

      // Lesson B is untouched: its own upload input is still enabled.
      const inputB = screen.getByLabelText(uploadVideoLabel("Lesson B"));
      expect(inputB).toBeEnabled();

      // The global tree is not frozen: Add row for a new section still
      // works — proving the upload never set a global `pending` flag (a
      // pending-disabled button would refuse the click regardless).
      fireEvent.click(screen.getByRole("button", { name: addSectionRowLabel() }));
      expect(screen.getByLabelText(DRAFT_SECTION_INPUT_LABEL)).toBeInTheDocument();

      // Other lesson/section controls stay interactive too.
      expect(screen.getByLabelText(sectionKebabLabel("Section Two"))).toBeEnabled();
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

      const inputA = screen.getByLabelText(uploadVideoLabel("Lesson A"));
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

      expect(screen.getByText("วิดีโอพร้อมใช้งาน")).toBeInTheDocument();
      expect(screen.getByText("กำลังอัปโหลด…")).toBeInTheDocument();
      expect(screen.queryByLabelText(uploadVideoLabel("Lesson A"))).not.toBeInTheDocument();
      expect(screen.queryByLabelText(uploadVideoLabel("Lesson B"))).not.toBeInTheDocument();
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

      const inputA = screen.getByLabelText(uploadVideoLabel("Lesson A"));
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

      const inputA = screen.getByLabelText(uploadVideoLabel("Lesson A"));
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

      const inputA = screen.getByLabelText(uploadVideoLabel("Lesson A"));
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

    it("shows 'กำลังอัปโหลด…' for a lesson with bunnyStatus: uploading", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("uploading")} isAdmin={false} />);
      expect(screen.getByText("กำลังอัปโหลด…")).toBeInTheDocument();
    });

    it("shows 'กำลังประมวลผลวิดีโอ…' for a lesson with bunnyStatus: processing", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("processing")} isAdmin={false} />);
      expect(screen.getByText("กำลังประมวลผลวิดีโอ…")).toBeInTheDocument();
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

      // 125s -> Math.round(125/60) = 2 -> "2 นาที" (formatLessonDuration).
      const label = screen.getByText("2 นาที");
      expect(label).toBeInTheDocument();
      expect(label.className).toContain("tabular-nums");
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

      expect(screen.queryByText(/นาที/)).not.toBeInTheDocument();
    });
  });

  // T2 (PR-3B) — an `errored` lesson (a video was attached but Bunny/the
  // upload ultimately failed, with no in-flight `uploads[lesson.id]` entry —
  // e.g. after a page reload past the failed session) must be surfaced
  // distinctly from the plain processing/finished cases, AND offer a way to
  // recover without deleting + re-adding the lesson. Mirrors the existing
  // upload.phase === "error" branch's role="alert" + retry-affordance shape.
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
      expect(screen.getByRole("alert")).toHaveTextContent("อัปโหลดล้มเหลว");

      cleanup();

      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("processing")} isAdmin={false} />);
      expect(screen.getByText("กำลังประมวลผลวิดีโอ…")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("wires the re-upload input on an errored lesson to createVideoAction", async () => {
      mockCreateVideo.mockResolvedValue({ ok: false, reason: "bunny_error" });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("errored")} isAdmin={false} />);

      const input = screen.getByLabelText(reuploadVideoLabel("Lesson A"));
      fireEvent.change(input, { target: { files: [makeFile()] } });

      await waitFor(() =>
        expect(mockCreateVideo).toHaveBeenCalledWith({ lessonId: "les-1", title: "Lesson A" }),
      );
    });

    it("does not surface an alert or re-upload input for a finished lesson", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithStatus("finished")} isAdmin={false} />);
      expect(screen.getByText("วิดีโอพร้อมใช้งาน")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByLabelText(reuploadVideoLabel("Lesson A"))).not.toBeInTheDocument();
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
      expect(screen.getByText("วิดีโอพร้อมใช้งาน")).toBeInTheDocument();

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

      const processingRegion = screen.getByText("กำลังประมวลผลวิดีโอ…").closest('[role="status"]');
      expect(processingRegion).toBeTruthy();
      expect(processingRegion).toHaveAttribute("aria-live", "polite");

      mockRefreshStatus.mockResolvedValue({ ok: true, status: "finished", durationSeconds: 12 });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });

      const readyRegion = screen.getByText("วิดีโอพร้อมใช้งาน").closest('[role="status"]');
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
      const input = screen.getByLabelText(uploadVideoLabel(title));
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
      await startUpload("Lesson A");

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
      const opts = await startUpload("Lesson A");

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
      const opts = await startUpload("Lesson A");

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
      await startUpload("Lesson A");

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
  // Unaffected by the V4 row-anatomy promotion: the section's tinted band
  // and the lesson's title row both still carry justify-between + flex-wrap.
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

      const link = screen.getByRole("link", { name: lessonEditChaptersLabel("Lesson A") });
      expect(link).toHaveAttribute(
        "href",
        `/admin/courses/${COURSE_ID}/lessons/les-1/chapters`,
      );
    });

    it("renders a disabled button (with reason) when the video is not finished", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWith("guid-1", "processing")} isAdmin={false} />);

      expect(screen.queryByRole("link", { name: lessonEditChaptersLabel("Lesson A") })).not.toBeInTheDocument();
      const button = screen.getByLabelText(lessonEditChaptersLabel("Lesson A"));
      expect(button.tagName).toBe("BUTTON");
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute("title", "Upload a video first");
    });

    it("renders a disabled button when the lesson has no video at all", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWith(null, null)} isAdmin={false} />);

      const button = screen.getByLabelText(lessonEditChaptersLabel("Lesson A"));
      expect(button.tagName).toBe("BUTTON");
      expect(button).toBeDisabled();
    });
  });

  // M1 (superseded by the V4 row-anatomy promotion) — the reorder/Rename/
  // Delete action cluster's gap was originally widened to gap-2 so the
  // always-visible destructive Delete button was harder to mis-tap next to
  // Rename/reorder. V4 resolves the underlying concern structurally instead:
  // Delete no longer sits beside anything — it's a role="menuitem" inside a
  // KebabMenu dropdown, whose own item spacing is pinned in
  // kebab-menu.test.tsx. This block now just pins the V4 reorder+kebab
  // cluster's own gap.
  describe("action cluster spacing (V4 row anatomy)", () => {
    it("uses gap-1 on the section reorder+kebab cluster", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const kebab = screen.getByLabelText(sectionKebabLabel("Section One"));
      expect(kebab.closest(".gap-1")).not.toBeNull();
    });

    it("uses gap-1 on the lesson reorder+kebab cluster", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const kebab = screen.getByLabelText(lessonKebabLabel("Lesson A"));
      expect(kebab.closest(".gap-1")).not.toBeNull();
    });
  });

  // F11 — per-lesson publish/draft. A "Draft" badge on unpublished lessons,
  // plus a Publish/Unpublish toggle wired through the same optimistic
  // runMutation idiom as rename/delete (instant flip, revert+alert+refresh on
  // refusal or throw), with an inline role="status" confirmation on success.
  // The toggle itself now lives inside the lesson's kebab menu (V4 anatomy).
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
      expect(screen.getByText("ฉบับร่าง")).toBeInTheDocument();

      cleanup();

      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(true)} isAdmin={false} />);
      expect(screen.queryByText("ฉบับร่าง")).not.toBeInTheDocument();
    });

    it("shows an Unpublish item for a published lesson and a Publish item for a draft lesson, inside the kebab menu", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(true)} isAdmin={false} />);
      openLessonKebab("Lesson A");
      expect(
        screen.getByRole("menuitem", { name: lessonPublishLabel("Lesson A", true) }),
      ).toBeInTheDocument();

      cleanup();

      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(false)} isAdmin={false} />);
      openLessonKebab("Lesson A");
      expect(
        screen.getByRole("menuitem", { name: lessonPublishLabel("Lesson A", false) }),
      ).toBeInTheDocument();
    });

    it("optimistically unpublishes a lesson, calls the action, and shows an inline status confirmation (no refresh)", async () => {
      mockSetLessonPublished.mockResolvedValue({ ok: true });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(true)} isAdmin={false} />);

      openLessonKebab("Lesson A");
      fireEvent.click(screen.getByRole("menuitem", { name: lessonPublishLabel("Lesson A", true) }));

      // Optimistic: the Draft badge appears immediately.
      expect(screen.getByText("ฉบับร่าง")).toBeInTheDocument();

      await waitFor(() =>
        expect(mockSetLessonPublished).toHaveBeenCalledWith({ lessonId: "les-1", published: false }),
      );
      await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
      expect(mockRouterRefresh).not.toHaveBeenCalled();
      // The control now flips to "Publish" now that the lesson is a draft.
      openLessonKebab("Lesson A");
      expect(
        screen.getByRole("menuitem", { name: lessonPublishLabel("Lesson A", false) }),
      ).toBeInTheDocument();
    });

    it("optimistically republishes a lesson and calls the action with published:true", async () => {
      mockSetLessonPublished.mockResolvedValue({ ok: true });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(false)} isAdmin={false} />);

      openLessonKebab("Lesson A");
      fireEvent.click(screen.getByRole("menuitem", { name: lessonPublishLabel("Lesson A", false) }));

      await waitFor(() =>
        expect(mockSetLessonPublished).toHaveBeenCalledWith({ lessonId: "les-1", published: true }),
      );
      await waitFor(() => expect(screen.queryByText("ฉบับร่าง")).not.toBeInTheDocument());
    });

    it("reverts and refreshes when the toggle is refused", async () => {
      mockSetLessonPublished.mockResolvedValue({ ok: false, reason: "not_owner" });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={treeWithPublished(true)} isAdmin={false} />);

      openLessonKebab("Lesson A");
      fireEvent.click(screen.getByRole("menuitem", { name: lessonPublishLabel("Lesson A", true) }));

      await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
      expect(screen.queryByText("ฉบับร่าง")).not.toBeInTheDocument();
      openLessonKebab("Lesson A");
      expect(
        screen.getByRole("menuitem", { name: lessonPublishLabel("Lesson A", true) }),
      ).toBeInTheDocument();
      expect(mockRouterRefresh).toHaveBeenCalled();
    });
  });

  // F11 — course-level publish/draft. A clear "Draft" indicator in the header
  // when unpublished, plus a Publish/Unpublish control wired the same way as
  // the per-lesson toggle (optimistic flip, revert+alert+refresh on refusal
  // or throw, inline role="status" confirmation on success). Out of this
  // task's scope — course-level chrome is untouched — so unaffected by the
  // V4 row-anatomy promotion.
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

  // F8 — the Retry/Re-upload/Add-video file-picker labels are outline-button
  // styled (`buttonVariants({ variant: "outline", size: "sm" })`), matching
  // the "Edit chapters" link's outline-button treatment. Assert on two
  // stable class tokens from that variant/size pair (`border-border` — the
  // outline variant's border color, `h-8` — the "sm" size's fixed height)
  // rather than the whole brittle class string, and assert `underline` is
  // gone. Each label must still directly wrap its `<input type="file">` —
  // that's what keeps the native no-JS file picker working.
  describe("outline-button styling for file-picker labels (F8)", () => {
    function labelFor(input: HTMLElement): HTMLLabelElement {
      const label = input.closest("label");
      if (!label) throw new Error("expected the file input to be wrapped in a <label>");
      return label;
    }

    it("styles the 'add video' label (no video yet) as an outline button, not an underlined link", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const input = screen.getByLabelText(uploadVideoLabel("Lesson A"));
      const label = labelFor(input);

      expect(label).toHaveClass("border-border", "h-8");
      expect(label).not.toHaveClass("underline");
    });

    it("styles the 're-upload' label (errored bunnyStatus, no in-flight upload) as an outline button", () => {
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

      const input = screen.getByLabelText(reuploadVideoLabel("Lesson A"));
      const label = labelFor(input);

      expect(label).toHaveClass("border-border", "h-8");
      expect(label).not.toHaveClass("underline");
    });

    it("styles the local-error retry label (in-flight tus upload failure) as an outline button", async () => {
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

      const inputA = screen.getByLabelText(uploadVideoLabel("Lesson A"));
      await user.upload(inputA, makeFile());

      await waitFor(() => expect(mockCapturedTusOptions.length).toBe(1));

      await act(async () => {
        mockCapturedTusOptions[0].onError?.(new Error("boom"));
      });

      expect(screen.getByText(/upload failed\. retry\./i)).toBeInTheDocument();
      const retryInput = screen.getByLabelText(reuploadVideoLabel("Lesson A"));
      const label = labelFor(retryInput);

      expect(label).toHaveClass("border-border", "h-8");
      expect(label).not.toHaveClass("underline");
    });
  });

  // V4 row anatomy — new coverage for this promotion: the whole-band click
  // target on SectionCollapse, interactive-header controls not bubbling into
  // it, the section kebab's locked item order (unpublish → rename → delete),
  // and the kebab-opened path into rename edit mode.
  describe("section collapse (V4 row anatomy)", () => {
    it("clicking the tinted band (not a button inside it) collapses and expands the section's lessons", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      const trigger = screen.getByLabelText(sectionCollapseLabel("Section One"));
      expect(trigger).toHaveAttribute("aria-expanded", "true");

      // jsdom never computes real grid layout (SectionCollapse's own JSDoc
      // flags this), so a collapsed section's content stays in the DOM —
      // assert the wrapper's grid-rows-[0fr]/[1fr] class instead of text
      // presence/absence, per the task brief's own guidance for this case.
      const wrapper = trigger.parentElement?.querySelector('[data-testid="section-collapse-wrapper"]');
      if (!wrapper) throw new Error("expected a section-collapse-wrapper sibling of the trigger");
      expect(wrapper).toHaveClass("grid-rows-[1fr]");

      // The h3 title text is non-interactive content inside the tinted band;
      // clicking it bubbles up to SectionCollapse's whole-band trigger.
      fireEvent.click(screen.getByRole("heading", { level: 3, name: "Section One" }));

      expect(trigger).toHaveAttribute("aria-expanded", "false");
      expect(wrapper).toHaveClass("grid-rows-[0fr]");

      fireEvent.click(screen.getByRole("heading", { level: 3, name: "Section One" }));
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      expect(wrapper).toHaveClass("grid-rows-[1fr]");
    });

    it("clicking the move-down button inside the header does not also collapse the section", () => {
      mockReorder.mockResolvedValue({ ok: true });
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      fireEvent.click(screen.getByLabelText(sectionMoveDownLabel("Section One")));

      expect(screen.getByLabelText(sectionCollapseLabel("Section One"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    });

    it("clicking the kebab trigger inside the header does not also collapse the section", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      openSectionKebab("Section One");

      expect(screen.getByLabelText(sectionCollapseLabel("Section One"))).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(screen.getByRole("menu")).toBeInTheDocument();
    });

    it("the section kebab menu's items appear in order: unpublish, rename, delete", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      openSectionKebab("Section One");

      const items = screen.getAllByRole("menuitem");
      expect(items.map((el) => el.getAttribute("aria-label"))).toEqual([
        sectionUnpublishLabel("Section One"),
        sectionRenameLabel("Section One"),
        sectionDeleteLabel("Section One"),
      ]);
    });

    it("opening a section's kebab and clicking rename enters edit mode", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      openSectionKebab("Section One");
      fireEvent.click(screen.getByRole("menuitem", { name: sectionRenameLabel("Section One") }));

      expect(screen.getByLabelText(/rename section section one/i)).toBeInTheDocument();
    });
  });

  // 3b — "Add row" becomes a local-only draft: clicking Add row never calls
  // a create action by itself, and the draft it inserts must not silently
  // orphan itself (abandoned mid-type) or silently vanish while the user is
  // still interacting with its own Save/Cancel controls.
  describe("add-row draft flow (3b — local-only until Save)", () => {
    it("Cancel discards the draft with zero create-action calls", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

      startSectionDraft("Intro");
      fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));

      expect(mockCreateSection).not.toHaveBeenCalled();
      expect(screen.queryByLabelText(DRAFT_SECTION_INPUT_LABEL)).not.toBeInTheDocument();
      expect(screen.getByText(/no sections yet/i)).toBeInTheDocument();
    });

    it("discards the draft on blur when focus truly leaves the form, with zero create-action calls", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

      startSectionDraft("Intro");
      const input = screen.getByLabelText(DRAFT_SECTION_INPUT_LABEL);
      const form = input.closest("form");
      if (!form) throw new Error("expected the draft input to be inside a form");

      // Focus truly leaves the form — relatedTarget is outside it (jsdom
      // also reports `null` for many real blur-to-nowhere cases; both count
      // as "left").
      fireEvent.blur(form, { relatedTarget: null });

      expect(mockCreateSection).not.toHaveBeenCalled();
      expect(screen.queryByLabelText(DRAFT_SECTION_INPUT_LABEL)).not.toBeInTheDocument();
    });

    it("does NOT discard the draft when focus moves within the form (Input -> Save button)", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

      startSectionDraft("Intro");
      const input = screen.getByLabelText(DRAFT_SECTION_INPUT_LABEL);
      const form = input.closest("form");
      if (!form) throw new Error("expected the draft input to be inside a form");
      const saveButton = screen.getByRole("button", { name: /^save$/i });

      fireEvent.blur(form, { relatedTarget: saveButton });

      // The draft survives — its input, still holding the typed title, is
      // still there.
      expect(screen.getByLabelText(DRAFT_SECTION_INPUT_LABEL)).toHaveValue("Intro");
      expect(mockCreateSection).not.toHaveBeenCalled();
    });

    it("silently discards an abandoned section draft when a second Add row (a lesson) is started instead", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      startSectionDraft("Abandoned");
      expect(screen.getByLabelText(DRAFT_SECTION_INPUT_LABEL)).toHaveValue("Abandoned");

      fireEvent.click(screen.getByRole("button", { name: addLessonRowLabel("Section One") }));

      // The first (section) draft is gone — `editing` is single-valued, and
      // starting a new Add row silently discards whatever unsaved draft was
      // still open, rather than leaving an orphaned empty-titled row.
      expect(screen.queryByLabelText(DRAFT_SECTION_INPUT_LABEL)).not.toBeInTheDocument();
      expect(mockCreateSection).not.toHaveBeenCalled();
      expect(mockCreateLesson).not.toHaveBeenCalled();
      // Exactly the new lesson draft is open now.
      expect(screen.getByLabelText(DRAFT_LESSON_INPUT_LABEL)).toBeInTheDocument();
    });

    it("silently discards an abandoned draft when a rename is started instead", () => {
      render(<CourseTreeEditor courseId={COURSE_ID} tree={TWO_SECTION_TREE} isAdmin={false} />);

      startSectionDraft("Abandoned");

      openSectionKebab("Section Two");
      fireEvent.click(screen.getByRole("menuitem", { name: sectionRenameLabel("Section Two") }));

      expect(screen.queryByLabelText(DRAFT_SECTION_INPUT_LABEL)).not.toBeInTheDocument();
      expect(mockCreateSection).not.toHaveBeenCalled();
      expect(screen.getByLabelText(/rename section section two/i)).toBeInTheDocument();
    });

    it("disables the Add row buttons while a draft's create is pending, so a second click can't orphan it", async () => {
      let resolveCreate!: (value: { ok: true; nodeId: string }) => void;
      mockCreateSection.mockReturnValue(
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
      );
      render(<CourseTreeEditor courseId={COURSE_ID} tree={EMPTY_TREE} isAdmin={false} />);

      startSectionDraft("Intro");
      saveDraft();

      await waitFor(() => expect(mockCreateSection).toHaveBeenCalled());
      expect(screen.getByRole("button", { name: addSectionRowLabel() })).toBeDisabled();

      await act(async () => {
        resolveCreate({ ok: true, nodeId: "sec-new" });
      });

      await waitFor(() =>
        expect(screen.getByRole("button", { name: addSectionRowLabel() })).toBeEnabled(),
      );
    });
  });
});
