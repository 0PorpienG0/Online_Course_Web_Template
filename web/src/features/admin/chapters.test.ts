import { beforeEach, describe, expect, it, vi } from "vitest";

// chapters.ts is a "use server" file: sessionGuard() runs first, and when it
// fails every action must short-circuit to { ok: false, reason: "unauthorized"
// } WITHOUT calling the pure core function at all (no role lookup, no ownership
// probe, no write). chapter-core.test.ts never exercises this branch (the core
// itself never returns "unauthorized" — only this wrapper's sessionGuard check
// does), so this file is the sole proof of that invariant.
//
// It is ALSO the sole proof of the session-provenance invariant: actorUserId
// passed to the core is always guard.user.id, never anything from the client
// input — even when the client smuggles an `actorUserId` field.
vi.mock("server-only", () => ({}));

const {
  sessionGuardMock,
  createChapter,
  updateChapterTitle,
  moveChapter,
  deleteChapter,
  // store method spies — used only to prove NONE are touched on the
  // unauthorized branch (the core module is mocked, so these can only fire if
  // the wrapper reaches past the guard, which it must not).
  getUserRole,
  isCourseTaughtBy,
  findLessonForChapter,
  findChapterById,
  createChapterStore,
  updateTitle,
  moveChapterStore,
  deleteChapterStore,
} = vi.hoisted(() => ({
  sessionGuardMock: vi.fn(),
  createChapter: vi.fn(),
  updateChapterTitle: vi.fn(),
  moveChapter: vi.fn(),
  deleteChapter: vi.fn(),
  getUserRole: vi.fn(),
  isCourseTaughtBy: vi.fn(),
  findLessonForChapter: vi.fn(),
  findChapterById: vi.fn(),
  createChapterStore: vi.fn(),
  updateTitle: vi.fn(),
  moveChapterStore: vi.fn(),
  deleteChapterStore: vi.fn(),
}));

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: sessionGuardMock,
}));

// The core is mocked so each action's delegation (args + pass-through return)
// is asserted directly, and so "core never called" proves the guard clause.
vi.mock("./chapter-core", () => ({
  createChapter,
  updateChapterTitle,
  moveChapter,
  deleteChapter,
}));

vi.mock("./stores", () => ({
  roleStore: { getUserRole },
  courseStore: { isCourseTaughtBy },
  lessonLookupStore: { findLessonForChapter },
  chapterStore: {
    findChapterById,
    createChapter: createChapterStore,
    updateTitle,
    moveChapter: moveChapterStore,
    deleteChapter: deleteChapterStore,
  },
}));

import {
  createChapterAction,
  updateChapterTitleAction,
  moveChapterAction,
  deleteChapterAction,
} from "./chapters";

const coreMocks = [createChapter, updateChapterTitle, moveChapter, deleteChapter];
const storeMocks = [
  getUserRole,
  isCourseTaughtBy,
  findLessonForChapter,
  findChapterById,
  createChapterStore,
  updateTitle,
  moveChapterStore,
  deleteChapterStore,
];

function expectNoCoreCalls() {
  for (const mock of coreMocks) {
    expect(mock).not.toHaveBeenCalled();
  }
}

function expectNoStoreCalls() {
  for (const mock of storeMocks) {
    expect(mock).not.toHaveBeenCalled();
  }
}

// The expected `stores` object the wrapper builds from ./stores. Every core
// call must receive exactly this (lessonLookupStore wired under the
// `lessonStore` key the core expects).
const expectedStores = {
  roleStore: { getUserRole },
  courseStore: { isCourseTaughtBy },
  lessonStore: { findLessonForChapter },
  chapterStore: {
    findChapterById,
    createChapter: createChapterStore,
    updateTitle,
    moveChapter: moveChapterStore,
    deleteChapter: deleteChapterStore,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionGuardMock.mockResolvedValue({ ok: false, status: 401 });
});

describe("chapter actions — unauthorized branch", () => {
  it("createChapterAction returns unauthorized and never calls the core", async () => {
    const result = await createChapterAction({ lessonId: "l1", startSeconds: 10, title: "X" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoCoreCalls();
    expectNoStoreCalls();
  });

  it("updateChapterTitleAction returns unauthorized and never calls the core", async () => {
    const result = await updateChapterTitleAction({ chapterId: "ch1", title: "X" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoCoreCalls();
    expectNoStoreCalls();
  });

  it("moveChapterAction returns unauthorized and never calls the core", async () => {
    const result = await moveChapterAction({ chapterId: "ch1", startSeconds: 20 });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoCoreCalls();
    expectNoStoreCalls();
  });

  it("deleteChapterAction returns unauthorized and never calls the core", async () => {
    const result = await deleteChapterAction({ chapterId: "ch1" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expectNoCoreCalls();
    expectNoStoreCalls();
  });
});

describe("chapter actions — guard ok: delegates to the core", () => {
  beforeEach(() => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "session-user" } });
  });

  it("createChapterAction delegates with session actorUserId + spread input, passing the core result through", async () => {
    createChapter.mockResolvedValue({ ok: true, chapterId: "ch-new" });

    const result = await createChapterAction({ lessonId: "l1", startSeconds: 10, title: "Intro" });

    expect(createChapter).toHaveBeenCalledWith(expectedStores, {
      actorUserId: "session-user",
      lessonId: "l1",
      startSeconds: 10,
      title: "Intro",
    });
    expect(result).toEqual({ ok: true, chapterId: "ch-new" });
  });

  it("updateChapterTitleAction delegates with session actorUserId + spread input, passing the core result through", async () => {
    updateChapterTitle.mockResolvedValue({ ok: true });

    const result = await updateChapterTitleAction({ chapterId: "ch1", title: "Renamed" });

    expect(updateChapterTitle).toHaveBeenCalledWith(expectedStores, {
      actorUserId: "session-user",
      chapterId: "ch1",
      title: "Renamed",
    });
    expect(result).toEqual({ ok: true });
  });

  it("moveChapterAction delegates with session actorUserId + spread input, passing the core result through", async () => {
    moveChapter.mockResolvedValue({ ok: true });

    const result = await moveChapterAction({ chapterId: "ch1", startSeconds: 42 });

    expect(moveChapter).toHaveBeenCalledWith(expectedStores, {
      actorUserId: "session-user",
      chapterId: "ch1",
      startSeconds: 42,
    });
    expect(result).toEqual({ ok: true });
  });

  it("deleteChapterAction delegates with session actorUserId + spread input, passing the core result through", async () => {
    deleteChapter.mockResolvedValue({ ok: true });

    const result = await deleteChapterAction({ chapterId: "ch1" });

    expect(deleteChapter).toHaveBeenCalledWith(expectedStores, {
      actorUserId: "session-user",
      chapterId: "ch1",
    });
    expect(result).toEqual({ ok: true });
  });
});

// ★ CRITICAL — session provenance. A crafted client input carrying its own
// `actorUserId` must NOT override the session-derived id. The value the core
// receives must always be guard.user.id.
describe("chapter actions — actorUserId always comes from the session, never the client", () => {
  beforeEach(() => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "session-user" } });
  });

  it("createChapterAction ignores a smuggled client actorUserId", async () => {
    createChapter.mockResolvedValue({ ok: true, chapterId: "ch-new" });

    await createChapterAction({
      lessonId: "l1",
      startSeconds: 10,
      title: "Intro",
      actorUserId: "attacker",
    } as Parameters<typeof createChapterAction>[0] & { actorUserId: string });

    const passed = createChapter.mock.calls[0][1];
    expect(passed.actorUserId).toBe("session-user");
    expect(passed.actorUserId).not.toBe("attacker");
  });

  it("updateChapterTitleAction ignores a smuggled client actorUserId", async () => {
    updateChapterTitle.mockResolvedValue({ ok: true });

    await updateChapterTitleAction({
      chapterId: "ch1",
      title: "Renamed",
      actorUserId: "attacker",
    } as Parameters<typeof updateChapterTitleAction>[0] & { actorUserId: string });

    const passed = updateChapterTitle.mock.calls[0][1];
    expect(passed.actorUserId).toBe("session-user");
    expect(passed.actorUserId).not.toBe("attacker");
  });

  it("moveChapterAction ignores a smuggled client actorUserId", async () => {
    moveChapter.mockResolvedValue({ ok: true });

    await moveChapterAction({
      chapterId: "ch1",
      startSeconds: 42,
      actorUserId: "attacker",
    } as Parameters<typeof moveChapterAction>[0] & { actorUserId: string });

    const passed = moveChapter.mock.calls[0][1];
    expect(passed.actorUserId).toBe("session-user");
    expect(passed.actorUserId).not.toBe("attacker");
  });

  it("deleteChapterAction ignores a smuggled client actorUserId", async () => {
    deleteChapter.mockResolvedValue({ ok: true });

    await deleteChapterAction({
      chapterId: "ch1",
      actorUserId: "attacker",
    } as Parameters<typeof deleteChapterAction>[0] & { actorUserId: string });

    const passed = deleteChapter.mock.calls[0][1];
    expect(passed.actorUserId).toBe("session-user");
    expect(passed.actorUserId).not.toBe("attacker");
  });
});
