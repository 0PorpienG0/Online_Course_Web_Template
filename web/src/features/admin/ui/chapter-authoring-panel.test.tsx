// @vitest-environment jsdom
//
// T6 (PR-B) — ChapterAuthoringPanel: the optimistic marker-list surface.
//
// The four PR-A server actions are mocked; the T5 authoring player is mocked to
// a lean stub that (a) captures the `onCapture`/`chapters` props into
// module-level cells so a test can drive a capture and read the rail input, and
// (b) renders a real <video> so the "move to current playhead" DOM read works.
// These tests pin the optimistic + rollback contract for every mutation.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

vi.mock("@/features/admin/chapters", () => ({
  createChapterAction: vi.fn(),
  updateChapterTitleAction: vi.fn(),
  moveChapterAction: vi.fn(),
  deleteChapterAction: vi.fn(),
}));

// Lean player stub — no fetch/HLS. Grabs onCapture + chapters, renders a video.
let capturedOnCapture: ((startSeconds: number) => void) | undefined;
let lastRailCount = -1;

vi.mock("./chapter-authoring-player", () => ({
  ChapterAuthoringPlayer: (props: {
    onCapture?: (s: number) => void;
    chapters?: unknown[];
  }) => {
    capturedOnCapture = props.onCapture;
    lastRailCount = props.chapters?.length ?? 0;
    return (
      <div data-testid="mock-player" data-rail-count={props.chapters?.length ?? 0}>
        <video data-testid="authoring-video" />
      </div>
    );
  },
}));

import {
  createChapterAction,
  updateChapterTitleAction,
  moveChapterAction,
  deleteChapterAction,
} from "@/features/admin/chapters";
import { ChapterAuthoringPanel, type AuthorChapter } from "./chapter-authoring-panel";

const mockCreate = vi.mocked(createChapterAction);
const mockUpdate = vi.mocked(updateChapterTitleAction);
const mockMove = vi.mocked(moveChapterAction);
const mockDelete = vi.mocked(deleteChapterAction);

const LESSON_ID = "lesson-1";

function twoChapters(): AuthorChapter[] {
  return [
    { id: "ch-1", startSeconds: 0, title: "Intro" },
    { id: "ch-2", startSeconds: 30, title: "Middle" },
  ];
}

function setPlayhead(seconds: number) {
  const video = screen.getByTestId("authoring-video") as HTMLVideoElement;
  Object.defineProperty(video, "currentTime", {
    configurable: true,
    value: seconds,
  });
}

beforeEach(() => {
  mockCreate.mockReset();
  mockUpdate.mockReset();
  mockMove.mockReset();
  mockDelete.mockReset();
  capturedOnCapture = undefined;
  lastRailCount = -1;
});

afterEach(() => {
  cleanup();
});

describe("ChapterAuthoringPanel — create (capture)", () => {
  it("inserts an optimistic row on capture, then reconciles the temp id on success", async () => {
    mockCreate.mockResolvedValue({ ok: true, chapterId: "ch-real" });
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    await act(async () => {
      capturedOnCapture?.(42);
    });

    expect(mockCreate).toHaveBeenCalledWith({
      lessonId: LESSON_ID,
      startSeconds: 42,
      title: "New chapter",
    });
    // Optimistic row is present (placeholder title + formatted time).
    await waitFor(() => expect(screen.getByText("New chapter")).toBeInTheDocument());
    expect(screen.getByText("0:42")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("rolls the optimistic row back and shows the reason when create is refused", async () => {
    mockCreate.mockResolvedValue({ ok: false, reason: "out_of_range" });
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    await act(async () => {
      capturedOnCapture?.(42);
    });

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/outside the video/i);
    // Optimistic row removed.
    expect(screen.queryByText("New chapter")).not.toBeInTheDocument();
  });

  it("maps duplicate_second to the friendly inline message and leaves the list unchanged", async () => {
    mockCreate.mockResolvedValue({ ok: false, reason: "duplicate_second" });
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );

    await act(async () => {
      capturedOnCapture?.(30); // same second as ch-2
    });

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/already exists at that second/i),
    );
    // The two seed rows remain; the optimistic dup was rolled back.
    expect(screen.getAllByTestId("chapter-row")).toHaveLength(2);
  });
});

describe("ChapterAuthoringPanel — edit title", () => {
  it("optimistically edits then persists on success", async () => {
    mockUpdate.mockResolvedValue({ ok: true });
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /edit title for intro/i }));
    const input = screen.getByLabelText(/chapter title for intro/i);
    fireEvent.change(input, { target: { value: "Introduction" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith({ chapterId: "ch-1", title: "Introduction" }),
    );
    await waitFor(() => expect(screen.getByText("Introduction")).toBeInTheDocument());
  });

  it("rolls the title back and shows the reason when the edit is refused", async () => {
    mockUpdate.mockResolvedValue({ ok: false, reason: "empty_title" });
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /edit title for intro/i }));
    const input = screen.getByLabelText(/chapter title for intro/i);
    fireEvent.change(input, { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/title required/i));
    // Reverted to the original title.
    expect(screen.getByText("Intro")).toBeInTheDocument();
    expect(screen.queryByText("Renamed")).not.toBeInTheDocument();
  });
});

describe("ChapterAuthoringPanel — move to playhead", () => {
  it("moves optimistically to the floored playhead and re-sorts on success", async () => {
    mockMove.mockResolvedValue({ ok: true });
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );

    setPlayhead(50.9);
    fireEvent.click(screen.getByRole("button", { name: /move intro to current time/i }));

    await waitFor(() =>
      expect(mockMove).toHaveBeenCalledWith({ chapterId: "ch-1", startSeconds: 50 }),
    );
    // ch-1 optimistically moved to 0:50 (floored).
    await waitFor(() => expect(screen.getByText("0:50")).toBeInTheDocument());
  });

  it("rolls back to the original second when move collides (duplicate_second)", async () => {
    mockMove.mockResolvedValue({ ok: false, reason: "duplicate_second" });
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );

    setPlayhead(30); // collides with ch-2
    fireEvent.click(screen.getByRole("button", { name: /move intro to current time/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/already exists at that second/i),
    );
    // ch-1 reverted to 0:00; no 0:30 duplicate introduced for Intro.
    expect(screen.getByText("0:00")).toBeInTheDocument();
  });
});

describe("ChapterAuthoringPanel — delete", () => {
  it("removes optimistically and stays removed on success", async () => {
    mockDelete.mockResolvedValue({ ok: true });
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /delete chapter intro/i }));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith({ chapterId: "ch-1" }));
    await waitFor(() => expect(screen.queryByText("Intro")).not.toBeInTheDocument());
    expect(screen.getByText("Middle")).toBeInTheDocument();
  });

  it("restores the row and shows the reason when delete is refused", async () => {
    mockDelete.mockResolvedValue({ ok: false, reason: "not_owner" });
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /delete chapter intro/i }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/courses you teach/i));
    expect(screen.getByText("Intro")).toBeInTheDocument();
  });
});

describe("ChapterAuthoringPanel — WYSIWYG rail", () => {
  it("hides the rail (empty chapters prop) when fewer than 2 chapters resolve", () => {
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={[{ id: "ch-1", startSeconds: 0, title: "Only" }]}
      />,
    );
    // A single chapter at 0 normalizes to length 1 -> [] (render nothing).
    expect(lastRailCount).toBe(0);
    expect(screen.getByTestId("mock-player")).toHaveAttribute("data-rail-count", "0");
  });

  it("passes a resolved rail (>=2 segments) when two chapters are present", () => {
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );
    expect(lastRailCount).toBeGreaterThanOrEqual(2);
  });
});

describe("ChapterAuthoringPanel — concurrent rollback isolation", () => {
  it("rolling back a failed move does not clobber a concurrent successful edit on another row", async () => {
    // ch-1 move is slow and will FAIL; ch-2 title edit succeeds meanwhile.
    let resolveMove!: (v: { ok: false; reason: string }) => void;
    mockMove.mockReturnValue(
      new Promise((r) => {
        resolveMove = r;
      }) as ReturnType<typeof moveChapterAction>,
    );
    mockUpdate.mockResolvedValue({ ok: true });

    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );

    // Start the slow move on ch-1 ("Intro") to the current playhead.
    setPlayhead(50);
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: /move intro to current time/i }),
      );
    });

    // Concurrently rename ch-2 ("Middle" -> "Middle v2") and save (resolves ok).
    fireEvent.click(screen.getByRole("button", { name: /edit title for middle/i }));
    fireEvent.change(screen.getByLabelText(/chapter title for middle/i), {
      target: { value: "Middle v2" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(screen.getByText("Middle v2")).toBeInTheDocument();

    // Now the move fails -> item-local rollback of ch-1 only.
    await act(async () => {
      resolveMove({ ok: false, reason: "duplicate_second" });
    });

    // The concurrent edit survives; ch-1 is restored (not lost).
    expect(screen.getByText("Middle v2")).toBeInTheDocument();
    expect(screen.queryByText("Middle")).not.toBeInTheDocument();
    expect(screen.getByText("Intro")).toBeInTheDocument();
  });
});
