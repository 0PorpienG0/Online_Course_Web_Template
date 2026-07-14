// @vitest-environment jsdom
//
// T6 (PR-B) — ChapterAuthoringPanel: the optimistic marker-list surface.
//
// The four PR-A server actions are mocked; the T5 AuthoringCoursePlayer (now
// the unified player, features/player/authoring-course-player.tsx) is mocked
// to a lean stub that (a) captures the `onCapture`/`chapters` props into
// module-level cells so a test can drive a capture and read the chapters
// forwarded to the player, and (b) hands back a FAKE PlayheadHandle via
// `onPlayheadReady` (mirroring the real T5 contract — no more DOM
// `querySelector`) so "move to current playhead" / pause / resume can be
// driven and asserted without a real <video>. These tests pin the
// optimistic + rollback contract for every mutation.
//
// Capture flow (name-then-create): Capture no longer inserts a row directly —
// it opens a real ChapterTitleDialog (not mocked, so its a11y/behavior is
// exercised for real) and the row is only created once the user confirms a
// title. Cancel creates nothing.

import { useEffect } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/features/admin/chapters", () => ({
  createChapterAction: vi.fn(),
  updateChapterTitleAction: vi.fn(),
  moveChapterAction: vi.fn(),
  deleteChapterAction: vi.fn(),
}));

// Lean player stub — no fetch/HLS/real <video>. Grabs onCapture + chapters,
// and synchronously hands the panel a fake PlayheadHandle via
// onPlayheadReady so Move/Jump/pause/resume can be driven from the test.
let capturedOnCapture: ((startSeconds: number) => void) | undefined;
let lastChapterCount = -1;
let mockPlayheadRaw = 0;
let mockIsPaused = true;
const mockSeek = vi.fn();
const mockPlay = vi.fn();
const mockPause = vi.fn();

vi.mock("@/features/player/authoring-course-player", () => ({
  AuthoringCoursePlayer: (props: {
    onCapture?: (s: number) => void;
    chapters?: unknown[];
    onPlayheadReady?: (handle: {
      readPlayhead: () => number | null;
      seek: (s: number) => void;
      play: () => void;
      pause: () => void;
      isPaused: () => boolean;
    }) => void;
  }) => {
    capturedOnCapture = props.onCapture;
    lastChapterCount = props.chapters?.length ?? 0;
    // Real effect (not a direct call during render) so this mirrors the real
    // component's behavior of handing the handle out once mounted/ready.
    useEffect(() => {
      props.onPlayheadReady?.({
        // Real PlayheadHandle.readPlayhead() contract: already floored.
        readPlayhead: () => Math.floor(mockPlayheadRaw),
        seek: (s: number) => mockSeek(s),
        play: () => {
          mockIsPaused = false;
          mockPlay();
        },
        pause: () => {
          mockIsPaused = true;
          mockPause();
        },
        isPaused: () => mockIsPaused,
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
      <div data-testid="mock-player" data-chapter-count={props.chapters?.length ?? 0} />
    );
  },
}));

import {
  createChapterAction,
  updateChapterTitleAction,
  moveChapterAction,
  deleteChapterAction,
} from "@/features/admin/chapters";
import type { ChapterReason } from "@/features/admin/chapter-core";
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

// Sets the RAW (unfloored) playhead the fake handle's readPlayhead() will
// floor on read — mirrors the old helper's `video.currentTime = seconds`.
function setPlayhead(seconds: number) {
  mockPlayheadRaw = seconds;
}

// Sets whether the fake handle reports "playing" (isPaused() === false)
// BEFORE a capture opens the dialog — mirrors the old helper's
// `Object.defineProperty(video, "paused", { value: false })`.
function setMockPlaying(playing: boolean) {
  mockIsPaused = !playing;
}

// Drives a capture through the real ChapterTitleDialog: opens it, types the
// title, and clicks Confirm.
async function captureAndConfirm(second: number, title: string) {
  await act(async () => {
    capturedOnCapture?.(second);
  });
  const input = await screen.findByPlaceholderText("Chapter title");
  const user = userEvent.setup();
  await user.type(input, title);
  await user.click(screen.getByRole("button", { name: /confirm/i }));
}

beforeEach(() => {
  mockCreate.mockReset();
  mockUpdate.mockReset();
  mockMove.mockReset();
  mockDelete.mockReset();
  capturedOnCapture = undefined;
  lastChapterCount = -1;
  mockPlayheadRaw = 0;
  mockIsPaused = true;
  mockSeek.mockClear();
  mockPlay.mockClear();
  mockPause.mockClear();
});

afterEach(() => {
  cleanup();
});

describe("ChapterAuthoringPanel — create (capture)", () => {
  it("opens a title dialog on capture and creates nothing until confirmed", async () => {
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    await act(async () => {
      capturedOnCapture?.(42);
    });

    expect(
      await screen.findByRole("dialog", { name: /new chapter at 0:42/i }),
    ).toBeInTheDocument();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(screen.queryByTestId("chapter-row")).not.toBeInTheDocument();
  });

  it("pauses the video when a capture opens the dialog", async () => {
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    await act(async () => {
      capturedOnCapture?.(42);
    });

    expect(mockPause).toHaveBeenCalled();
  });

  it("confirming the dialog creates the chapter with the typed title", async () => {
    mockCreate.mockResolvedValue({ ok: true, chapterId: "ch-real" });
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    await captureAndConfirm(42, "Intro");

    expect(mockCreate).toHaveBeenCalledWith({
      lessonId: LESSON_ID,
      startSeconds: 42,
      title: "Intro",
    });
    await waitFor(() => expect(screen.getByText("Intro")).toBeInTheDocument());
    expect(screen.getByText("0:42")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("cancelling the dialog (Escape) creates nothing", async () => {
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    await act(async () => {
      capturedOnCapture?.(42);
    });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });

    expect(mockCreate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByTestId("chapter-row")).not.toBeInTheDocument();
  });

  it("cancelling the dialog (Cancel button) creates nothing", async () => {
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    await act(async () => {
      capturedOnCapture?.(42);
    });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    });

    expect(mockCreate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByTestId("chapter-row")).not.toBeInTheDocument();
  });

  it("resumes the video after confirm when it was playing", async () => {
    mockCreate.mockResolvedValue({ ok: true, chapterId: "ch-real" });
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    setMockPlaying(true);

    await captureAndConfirm(42, "Intro");

    expect(mockPlay).toHaveBeenCalled();
  });

  it("resumes the video after cancel when it was playing", async () => {
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    setMockPlaying(true);

    await act(async () => {
      capturedOnCapture?.(42);
    });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    });

    expect(mockPlay).toHaveBeenCalled();
  });

  it("does not resume after close when the video was already paused", async () => {
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    // The fake handle defaults isPaused() -> true (mirrors jsdom's real
    // video.paused default) — do not override it.
    await act(async () => {
      capturedOnCapture?.(42);
    });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    });

    expect(mockPlay).not.toHaveBeenCalled();
  });

  it("rolls the optimistic row back and shows the reason when create is refused", async () => {
    mockCreate.mockResolvedValue({ ok: false, reason: "duplicate_second" });
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );

    await captureAndConfirm(30, "Newcap"); // same second as ch-2

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/already exists at that second/i),
    );
    // The optimistic row is rolled back; only the two seed rows remain.
    expect(screen.queryByText("Newcap")).not.toBeInTheDocument();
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

// The WYSIWYG rail's normalizeChapters threshold (<2 usable chapters ->
// render nothing) is no longer the panel's responsibility: T5's
// AuthoringCoursePlayer -> CoursePlayer -> PlayerCore normalizes against the
// REAL HLS video duration itself (the same shared code path the student
// watch page uses, exercised by course-player.test.tsx and unit-tested
// directly in chapters.test.ts's normalizeChapters suite). This panel's job
// is now just to forward the authored (unnormalized) chapter rows through.
describe("ChapterAuthoringPanel — forwards authored chapters to the player", () => {
  it("forwards exactly one authored chapter per chapter row (unnormalized)", () => {
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={[{ id: "ch-1", startSeconds: 0, title: "Only" }]}
      />,
    );
    expect(lastChapterCount).toBe(1);
    expect(screen.getByTestId("mock-player")).toHaveAttribute("data-chapter-count", "1");
  });

  it("forwards all authored chapters when several are present", () => {
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );
    expect(lastChapterCount).toBe(2);
  });
});

describe("ChapterAuthoringPanel — concurrent rollback isolation", () => {
  it("rolling back a failed move does not clobber a concurrent successful edit on another row", async () => {
    // ch-1 move is slow and will FAIL; ch-2 title edit succeeds meanwhile.
    let resolveMove!: (v: { ok: false; reason: ChapterReason }) => void;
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

  it("cancelling one capture dialog does not affect a concurrent confirmed capture", async () => {
    mockCreate.mockResolvedValue({ ok: true, chapterId: "ch-real" });
    render(
      <ChapterAuthoringPanel lessonId={LESSON_ID} durationSeconds={100} initialChapters={[]} />,
    );

    // Open + cancel a capture at 10s — creates nothing.
    await act(async () => {
      capturedOnCapture?.(10);
    });
    await screen.findByRole("dialog");
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Then capture + confirm at 20s — creates exactly one row.
    await captureAndConfirm(20, "Kept");

    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledWith({
      lessonId: LESSON_ID,
      startSeconds: 20,
      title: "Kept",
    });
    await waitFor(() => expect(screen.getByText("Kept")).toBeInTheDocument());
    expect(screen.getAllByTestId("chapter-row")).toHaveLength(1);
  });
});

// DESIGN "Numerals — hard rule": user-facing numbers (here, the chapter
// timestamp) render in the body sans with `tabular-nums`, never mono — mono
// is reserved for machine strings only.
describe("ChapterAuthoringPanel — timestamp numerals (DESIGN numerals rule)", () => {
  it("renders the chapter timestamp with tabular-nums and never font-mono", () => {
    render(
      <ChapterAuthoringPanel
        lessonId={LESSON_ID}
        durationSeconds={100}
        initialChapters={twoChapters()}
      />,
    );

    const timestamp = screen.getByText("0:30");
    expect(timestamp.className).toContain("tabular-nums");
    expect(timestamp.className).not.toMatch(/font-mono/);
  });
});
