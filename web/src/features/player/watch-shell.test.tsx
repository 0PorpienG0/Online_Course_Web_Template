// @vitest-environment jsdom
//
// T2 — WatchShell tests.
//
// Strategy: WatchShell's own job is ORCHESTRATION (optimistic swap, rollback,
// popstate, mirror warming) — the heavy player itself (mint/hls/protection)
// is already exhaustively covered by course-player.test.tsx and
// player-core.test.tsx. So here `./course-player` is replaced with a thin
// stub that surfaces exactly the props WatchShell threads through
// (lessonId/title/initialPositionSeconds/nextLessonId/autoPlay) as text nodes,
// plus two buttons that invoke `onRequestNext` / `onCommitPosition` on
// demand — letting tests drive PlayerCore's callback contract without
// bootstrapping a real HLS session. `switchLessonAction` (the server action)
// is mocked with a controllable deferred so tests can assert the OPTIMISTIC
// state before the network round-trip resolves.
//
// The rail itself (CourseOutline) is the REAL component — rail-click
// coverage should exercise the actual onSelectLesson wiring, not a stub.
//
// Test plan:
//   WS1 — Rail select: switchLessonAction called with the new id;
//         currentLessonId updates optimistically BEFORE resolution;
//         pushState called with the new URL.
//   WS2 — no_access/error response rolls currentLessonId back to the
//         previous lesson (and the URL).
//   WS3 — ok response with refreshed progress warms the mirror (position +
//         header progress reflect the update).
//   WS4 — popstate swaps in place without calling pushState.
//   WS5 — Continue (onRequestNext) targets nextRecordedInFlattenedOrder,
//         skipping a coming-soon lesson.
//   WS6 — D3 resume: A -> B -> A uses A's onCommitPosition-reported position,
//         not the stale initial value.
//   WS7 — coming_soon response does NOT roll back; renders the coming-soon
//         card for the newly selected lesson.
//   WS8 — Fix 2: the very first render passes autoPlay: true to CoursePlayer
//         (the initial /watch load now attempts autoplay); popstate restore
//         still passes autoPlay: false (re-asserted alongside WS4).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent, within } from "@testing-library/react";
import React from "react";

import type { CourseOutline as CourseOutlineData } from "./outline-core";
import type { SwitchLessonResult } from "./switch-lesson-core";

// ---------------------------------------------------------------------------
// Mock: ./course-player — thin stub exposing the props WatchShell threads
// through, plus buttons to fire the two callback props on demand.
// ---------------------------------------------------------------------------

const stubState = vi.hoisted(() => ({ commitPosition: 0 }));

vi.mock("./course-player", () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  CoursePlayer: (props: any) => (
    <div data-testid="course-player-stub">
      <span data-testid="stub-lesson-id">{props.lessonId}</span>
      <span data-testid="stub-title">{props.title ?? ""}</span>
      <span data-testid="stub-position">{props.initialPositionSeconds}</span>
      <span data-testid="stub-next-lesson-id">{props.nextLessonId ?? ""}</span>
      <span data-testid="stub-autoplay">{String(props.autoPlay)}</span>
      <button
        type="button"
        data-testid="stub-request-next"
        onClick={() => props.onRequestNext?.(props.nextLessonId)}
      >
        request-next
      </button>
      <button
        type="button"
        data-testid="stub-commit-position"
        onClick={() => props.onCommitPosition?.(props.lessonId, stubState.commitPosition)}
      >
        commit-position
      </button>
    </div>
  ),
}));

// ---------------------------------------------------------------------------
// Mock: ./switch-lesson-action — a controllable deferred queue so tests can
// assert optimistic (pre-resolution) state, then resolve on demand.
// ---------------------------------------------------------------------------

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const switchState = vi.hoisted(() => ({
  deferreds: [] as Array<{ lessonId: string; deferred: Deferred<unknown> }>,
}));

const mockSwitchLessonAction = vi.fn((lessonId: string) => {
  const deferred = createDeferred<SwitchLessonResult>();
  switchState.deferreds.push({ lessonId, deferred: deferred as Deferred<unknown> });
  return deferred.promise;
});

vi.mock("./switch-lesson-action", () => ({
  switchLessonAction: (lessonId: string) => mockSwitchLessonAction(lessonId),
}));

// ---------------------------------------------------------------------------
// Import after mocks (hoisted by vitest).
// ---------------------------------------------------------------------------

import { WatchShell, type WatchShellProps } from "./watch-shell";
import { WATCH_COPY } from "./watch-copy";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeOutline(
  lessons: Array<{ id: string; title: string; hasVideo?: boolean; positionSeconds?: number }>,
): CourseOutlineData {
  return {
    courseId: "course-1",
    slug: "course-x",
    title: "Course X",
    description: null,
    chapters: [
      {
        id: "chapter-1",
        title: "Chapter 1",
        order: 0,
        lessons: lessons.map((l, i) => ({
          id: l.id,
          title: l.title,
          order: i,
          durationSeconds: null,
          isPreview: false,
          hasVideo: l.hasVideo ?? true,
          progress: {
            positionSeconds: l.positionSeconds ?? 0,
            completed: false,
            updatedAt: null,
          },
        })),
      },
    ],
  };
}

const TWO_LESSON_OUTLINE = makeOutline([
  { id: "lesson-a", title: "Lesson A", positionSeconds: 5 },
  { id: "lesson-b", title: "Lesson B" },
]);

function baseProps(overrides: Partial<WatchShellProps> = {}): WatchShellProps {
  return {
    initialLessonId: "lesson-a",
    initialOutline: TWO_LESSON_OUTLINE,
    initialChapters: [],
    initialTitle: "Lesson A",
    initialPositionSeconds: 5,
    courseTitle: "Course X",
    courseSlug: "course-x",
    showRail: true,
    initialSummary: { completedCount: 0, total: 2, continueLessonId: null },
    initialCourseTotal: null,
    name: "Alice Example",
    email: "alice@example.com",
    maskedId: "ID ••• ••• 4242",
    seed: "seed-1",
    ...overrides,
  };
}

function okResult(overrides: Partial<Extract<SwitchLessonResult, { ok: true }>> = {}): SwitchLessonResult {
  return {
    ok: true,
    lessonId: "lesson-b",
    title: "Lesson B",
    initialPositionSeconds: 0,
    nextLessonId: null,
    chapters: [],
    outline: TWO_LESSON_OUTLINE,
    summary: { completedCount: 0, total: 2, continueLessonId: null },
    courseTotal: null,
    ...overrides,
  };
}

beforeEach(() => {
  mockSwitchLessonAction.mockClear();
  switchState.deferreds = [];
  stubState.commitPosition = 0;
  window.history.replaceState(null, "", "/watch/lesson-a");
  // jsdom does not implement scrollIntoView; CourseOutline's "follow-current"
  // effect (mode="watch") calls it on every currentLessonId change.
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  // vi.spyOn(window.history, "pushState") persists across tests unless
  // restored — without this, a later test's spy would inherit call history
  // from every earlier test in this file (window.history is a shared jsdom
  // global, not re-created per test).
  vi.restoreAllMocks();
});

/** Resolves the Nth (0-indexed) switchLessonAction call. */
async function resolveSwitch(index: number, result: SwitchLessonResult) {
  const entry = switchState.deferreds[index];
  await act(async () => {
    entry.deferred.resolve(result);
    await Promise.resolve();
    await Promise.resolve();
  });
}

// ===========================================================================
// WS1 — Rail select: optimistic update + pushState, action called
// ===========================================================================

describe("WatchShell — rail select (WS1)", () => {
  it("optimistically swaps currentLessonId and pushes the URL BEFORE the action resolves", async () => {
    const pushStateSpy = vi.spyOn(window.history, "pushState");

    render(<WatchShell {...baseProps()} />);

    expect(screen.getByTestId("stub-lesson-id").textContent).toBe("lesson-a");

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });

    // Optimistic: currentLessonId already lesson-b, action still pending.
    expect(screen.getByTestId("stub-lesson-id").textContent).toBe("lesson-b");
    expect(mockSwitchLessonAction).toHaveBeenCalledWith("lesson-b");
    expect(pushStateSpy).toHaveBeenCalledWith(
      { lessonId: "lesson-b" },
      "",
      "/watch/lesson-b",
    );

    // Not yet resolved.
    expect(switchState.deferreds).toHaveLength(1);
  });
});

// ===========================================================================
// WS2 — failure rollback
// ===========================================================================

describe("WatchShell — failure rollback (WS2)", () => {
  it("no_access rolls currentLessonId (and the URL) back to the previous lesson via replaceState, not pushState", async () => {
    const pushStateSpy = vi.spyOn(window.history, "pushState");
    const replaceStateSpy = vi.spyOn(window.history, "replaceState");
    render(<WatchShell {...baseProps()} />);

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });
    expect(screen.getByTestId("stub-lesson-id").textContent).toBe("lesson-b");
    // Optimistic forward navigation pushed the (failing) lesson.
    expect(pushStateSpy).toHaveBeenCalledWith(
      { lessonId: "lesson-b" },
      "",
      "/watch/lesson-b",
    );

    await resolveSwitch(0, { ok: false, reason: "no_access" });

    expect(screen.getByTestId("stub-lesson-id").textContent).toBe("lesson-a");
    // Rollback REPLACES the failing entry with the last-good lesson rather
    // than appending a forward entry — otherwise a persistent failure would
    // grow history and bounce the user forward on every Back.
    expect(replaceStateSpy).toHaveBeenLastCalledWith(
      { lessonId: "lesson-a" },
      "",
      "/watch/lesson-a",
    );
    expect(pushStateSpy).not.toHaveBeenCalledWith(
      { lessonId: "lesson-a" },
      "",
      "/watch/lesson-a",
    );
  });

  it("error rolls back exactly like no_access", async () => {
    render(<WatchShell {...baseProps()} />);

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });

    await resolveSwitch(0, { ok: false, reason: "error" });

    expect(screen.getByTestId("stub-lesson-id").textContent).toBe("lesson-a");
  });
});

// ===========================================================================
// WS3 — ok response warms the mirror
// ===========================================================================

describe("WatchShell — mirror warming on ok (WS3)", () => {
  it("a refreshed position/progress from the action updates the render", async () => {
    render(<WatchShell {...baseProps()} />);

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });

    await resolveSwitch(
      0,
      okResult({
        lessonId: "lesson-b",
        title: "Lesson B",
        initialPositionSeconds: 77,
        summary: { completedCount: 1, total: 2, continueLessonId: "lesson-b" },
        courseTotal: "10m",
      }),
    );

    expect(screen.getByTestId("stub-position").textContent).toBe("77");
    // Header reflects the refreshed summary.
    expect(screen.getByText(`1 / 2 ${WATCH_COPY.rail.lessonsUnit}`)).toBeInTheDocument();
    expect(screen.getByText("10m")).toBeInTheDocument();
  });
});

// ===========================================================================
// WS4 — popstate swaps in place without pushState
// ===========================================================================

describe("WatchShell — popstate (WS4)", () => {
  it("restores the URL's lesson in place, paused, without calling pushState", async () => {
    render(<WatchShell {...baseProps({ initialLessonId: "lesson-b" })} />);

    expect(screen.getByTestId("stub-lesson-id").textContent).toBe("lesson-b");

    const pushStateSpy = vi.spyOn(window.history, "pushState");

    await act(async () => {
      window.dispatchEvent(
        new PopStateEvent("popstate", { state: { lessonId: "lesson-a" } }),
      );
    });

    expect(screen.getByTestId("stub-lesson-id").textContent).toBe("lesson-a");
    expect(screen.getByTestId("stub-autoplay").textContent).toBe("false");
    expect(pushStateSpy).not.toHaveBeenCalled();
    expect(mockSwitchLessonAction).toHaveBeenCalledWith("lesson-a");
  });
});

// ===========================================================================
// WS8 — Fix 2: first-load autoplay; popstate restore stays paused
// ===========================================================================

describe("WatchShell — first-load autoplay (WS8, Fix 2)", () => {
  it("passes autoPlay: true to CoursePlayer on the very first render", () => {
    render(<WatchShell {...baseProps()} />);

    expect(screen.getByTestId("stub-autoplay").textContent).toBe("true");
  });

  it("a popstate restore still passes autoPlay: false, overriding the first-load true", async () => {
    render(<WatchShell {...baseProps({ initialLessonId: "lesson-b" })} />);

    // First render — autoplay should have been true before any user action.
    expect(screen.getByTestId("stub-autoplay").textContent).toBe("true");

    await act(async () => {
      window.dispatchEvent(
        new PopStateEvent("popstate", { state: { lessonId: "lesson-a" } }),
      );
    });

    expect(screen.getByTestId("stub-autoplay").textContent).toBe("false");
  });
});

// ===========================================================================
// WS5 — Continue skips coming-soon lessons
// ===========================================================================

describe("WatchShell — Continue skips coming-soon (WS5)", () => {
  it("onRequestNext targets the next RECORDED lesson, not the coming-soon one in between", async () => {
    const outline = makeOutline([
      { id: "lesson-a", title: "Lesson A" },
      { id: "lesson-b", title: "Lesson B", hasVideo: false },
      { id: "lesson-c", title: "Lesson C" },
    ]);

    render(
      <WatchShell
        {...baseProps({
          initialOutline: outline,
          initialSummary: { completedCount: 0, total: 3, continueLessonId: null },
        })}
      />,
    );

    // The player stub's nextLessonId prop should already skip lesson-b.
    expect(screen.getByTestId("stub-next-lesson-id").textContent).toBe("lesson-c");

    await act(async () => {
      fireEvent.click(screen.getByTestId("stub-request-next"));
    });

    expect(mockSwitchLessonAction).toHaveBeenCalledWith("lesson-c");
    expect(screen.getByTestId("stub-lesson-id").textContent).toBe("lesson-c");
  });
});

// ===========================================================================
// WS6 — D3 resume: A -> B -> A uses the committed position
// ===========================================================================

describe("WatchShell — D3 resume A->B->A (WS6)", () => {
  it("returning to A after a commit uses the committed position, not the stale initial one", async () => {
    render(<WatchShell {...baseProps()} />);

    expect(screen.getByTestId("stub-position").textContent).toBe("5");

    // Simulate PlayerCore reporting A's position on the way out.
    stubState.commitPosition = 42;
    await act(async () => {
      fireEvent.click(screen.getByTestId("stub-commit-position"));
    });

    // Swap to B (leave A's entry alone).
    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });
    expect(screen.getByTestId("stub-lesson-id").textContent).toBe("lesson-b");

    // Swap back to A — must still be visible in the rail (same open chapter).
    const lessonARow = screen.getByText("Lesson A").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonARow);
    });

    expect(screen.getByTestId("stub-lesson-id").textContent).toBe("lesson-a");
    expect(screen.getByTestId("stub-position").textContent).toBe("42");
  });
});

// ===========================================================================
// WS7 — coming_soon does not roll back
// ===========================================================================

describe("WatchShell — coming_soon does not roll back (WS7)", () => {
  it("renders the coming-soon card for the newly selected lesson and keeps currentLessonId there", async () => {
    render(<WatchShell {...baseProps()} />);

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });

    await resolveSwitch(0, { ok: false, reason: "coming_soon" });

    expect(screen.getByTestId("watch-shell-coming-soon")).toBeInTheDocument();
    expect(screen.queryByTestId("course-player-stub")).toBeNull();
  });
});

// ===========================================================================
// F15 — failed switch surfaces a visible alert (silent-failure fix)
// ===========================================================================

describe("WatchShell — failed switch alert (F15)", () => {
  it("shows a role=alert banner naming the lesson we stayed on after a no_access failure", async () => {
    render(<WatchShell {...baseProps()} />);

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });

    await resolveSwitch(0, { ok: false, reason: "no_access" });

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(WATCH_COPY.switchAlert.failedPrefix);
    expect(alert.textContent).toMatch(/Lesson A/);
  });

  it("shows the banner after an error failure", async () => {
    render(<WatchShell {...baseProps()} />);

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });

    await resolveSwitch(0, { ok: false, reason: "error" });

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(WATCH_COPY.switchAlert.failedPrefix);
  });

  it("shows the banner after a not_found failure", async () => {
    render(<WatchShell {...baseProps()} />);

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });

    await resolveSwitch(0, { ok: false, reason: "not_found" });

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(WATCH_COPY.switchAlert.failedPrefix);
  });

  it("shows no banner on a successful select, and clears a previously-shown one", async () => {
    render(<WatchShell {...baseProps()} />);

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });
    await resolveSwitch(0, { ok: false, reason: "no_access" });
    expect(screen.getByRole("alert")).toBeInTheDocument();

    // Select lesson-b again; this time it succeeds — the stale banner from
    // the previous failed attempt must clear.
    const lessonBRowAgain = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRowAgain);
    });
    expect(screen.queryByRole("alert")).toBeNull();

    await resolveSwitch(1, okResult());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("auto-clears the banner after 6 seconds", async () => {
    vi.useFakeTimers();
    try {
      render(<WatchShell {...baseProps()} />);

      const lessonBRow = screen.getByText("Lesson B").closest("a")!;
      await act(async () => {
        fireEvent.click(lessonBRow);
      });
      await act(async () => {
        switchState.deferreds[0].deferred.resolve({ ok: false, reason: "no_access" });
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByRole("alert")).toBeInTheDocument();

      await act(async () => {
        vi.advanceTimersByTime(6000);
      });

      expect(screen.queryByRole("alert")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("dismiss button removes the banner", async () => {
    render(<WatchShell {...baseProps()} />);

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });
    await resolveSwitch(0, { ok: false, reason: "no_access" });

    expect(screen.getByRole("alert")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: WATCH_COPY.switchAlert.dismiss }));
    });

    expect(screen.queryByRole("alert")).toBeNull();
  });
});

// ===========================================================================
// Decision 5/6 — rail column height-lock (items-stretch) + overlay scrollbar
//
// The outer two-column container gets `lg:items-stretch` (Decision 5). That
// alone only stretches the RAIL'S OUTER FLEX-ITEM box to match the player
// column's height -- CSS `max-height` on the nested scrollable div doesn't
// care about its ancestor's height at all, so the visible/scrollable rail
// box only actually fills that stretched space if `h-full` is threaded down
// the whole chain (flex-item wrapper -> OverlayScrollbar's viewport). These
// tests assert that full chain, not just the outer container's class.
//
// Decision 6: the rail's scroll container is now OverlayScrollbar, not a
// bare `overflow-y-auto` div -- native scrollbar hidden, custom thumb takes
// over.
// ===========================================================================

describe("WatchShell — rail column layout (Decision 5 height-lock, Decision 6 scrollbar)", () => {
  it("the two-column container stretches its columns cross-axis (lg:items-stretch)", () => {
    render(<WatchShell {...baseProps()} />);
    const columns = screen.getByTestId("watch-shell-columns");
    expect(columns.className).toMatch(/\blg:items-stretch\b/);
  });

  it("threads lg:h-full down the rail column so the stretch reaches the actual scroll viewport", () => {
    render(<WatchShell {...baseProps()} />);

    const column = screen.getByTestId("watch-rail-column");
    expect(column.className).toMatch(/\blg:h-full\b/);

    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    expect(viewport.className).toMatch(/\blg:h-full\b/);
    // The viewport-capping/sticky/scroll classes the old bare div carried
    // must still be present -- only the element rendering them changed.
    expect(viewport.className).toContain("lg:max-h-[calc(100vh-6rem)]");
    expect(viewport.className).toMatch(/\blg:overflow-y-auto\b/);
    expect(viewport.className).toMatch(/\blg:sticky\b/);
    expect(viewport.className).toMatch(/\blg:top-20\b/);
  });

  it("renders the rail content inside the overlay scrollbar's viewport, native scrollbar hidden", () => {
    render(<WatchShell {...baseProps()} />);

    const viewport = screen.getByTestId("overlay-scrollbar-viewport");
    expect(viewport.querySelector('[data-testid="rail-outline"]')).not.toBeNull();
    expect(viewport.className).toContain("[scrollbar-width:none]");
    expect(viewport.className).toContain("[&::-webkit-scrollbar]:hidden");
  });
});

// ===========================================================================
// Rail/video top-edge alignment
//
// The back link (and, when present, the switch-failed alert) used to render
// INSIDE the player column, above <CoursePlayer>. That pushed the video's own
// top edge below the rail column's top edge (the rail has nothing above it),
// so "Now Playing" sat higher on the page than the video -- misaligned. Fix:
// the back link and switch-failed alert render above the whole two-column
// row (full width, outside "watch-shell-columns"), so both columns -- and
// therefore the video and the rail's "Now Playing" heading -- start at the
// exact same y-position, whether or not the alert is showing.
// ===========================================================================

describe("WatchShell — rail/video top-edge alignment", () => {
  it("renders the back link above the two-column row, not inside the player column", () => {
    render(<WatchShell {...baseProps()} />);

    const backLinkText = screen.getByText("Course X");
    const columns = screen.getByTestId("watch-shell-columns");

    expect(columns.contains(backLinkText)).toBe(false);
    expect(
      backLinkText.compareDocumentPosition(columns) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Player and rail are still both inside the two-column row.
    expect(within(columns).getByTestId("course-player-stub")).toBeInTheDocument();
    expect(within(columns).getByTestId("watch-rail-column")).toBeInTheDocument();
  });

  it("keeps the switch-failed alert above the two-column row too, so alignment holds whether or not it's showing", async () => {
    render(<WatchShell {...baseProps()} />);

    const lessonBRow = screen.getByText("Lesson B").closest("a")!;
    await act(async () => {
      fireEvent.click(lessonBRow);
    });
    await resolveSwitch(0, { ok: false, reason: "no_access" });

    const alert = screen.getByRole("alert");
    const columns = screen.getByTestId("watch-shell-columns");

    expect(columns.contains(alert)).toBe(false);
  });
});
