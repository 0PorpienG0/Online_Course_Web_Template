import { beforeEach, describe, expect, it, vi } from "vitest";

// content-video.ts is a "use server" file: sessionGuard() runs first, and
// when it fails every action must short-circuit to { ok: false, reason:
// "unauthorized" } WITHOUT touching any store, the Bunny gateway, or the
// pure core (attachVideo/resolveStatus). video-attach-core.test.ts never
// exercises this branch (the core itself never returns "unauthorized" —
// only this wrapper's sessionGuard check does), so this file is the sole
// proof of that invariant.
vi.mock("server-only", () => ({}));

const {
  sessionGuardMock,
  getUserRole,
  isCourseTaughtBy,
  findNode,
  listSiblings,
  createNode,
  renameNode,
  deleteNode,
  reorderSwap,
  setBunnyGuid,
  setBunnyStatus,
  backfillDuration,
  clearVideo,
  getVideoRef,
  setUploadDeadline,
  createVideo,
  getVideoStatus,
  mintTusUpload,
  deleteVideo,
  attachVideo,
  resolveStatus,
  markUploadInterrupted,
  extendUploadDeadline,
} = vi.hoisted(() => ({
  sessionGuardMock: vi.fn(),
  getUserRole: vi.fn(),
  isCourseTaughtBy: vi.fn(),
  findNode: vi.fn(),
  listSiblings: vi.fn(),
  createNode: vi.fn(),
  renameNode: vi.fn(),
  deleteNode: vi.fn(),
  reorderSwap: vi.fn(),
  setBunnyGuid: vi.fn(),
  setBunnyStatus: vi.fn(),
  backfillDuration: vi.fn(),
  clearVideo: vi.fn(),
  getVideoRef: vi.fn(),
  setUploadDeadline: vi.fn(),
  createVideo: vi.fn(),
  getVideoStatus: vi.fn(),
  mintTusUpload: vi.fn(),
  deleteVideo: vi.fn(),
  attachVideo: vi.fn(),
  resolveStatus: vi.fn(),
  markUploadInterrupted: vi.fn(),
  extendUploadDeadline: vi.fn(),
}));

vi.mock("@/features/auth/session-guard.server", () => ({
  sessionGuard: sessionGuardMock,
}));

vi.mock("./stores", () => ({
  roleStore: { getUserRole },
  courseStore: { isCourseTaughtBy },
  nodeStore: {
    findNode,
    listSiblings,
    createNode,
    renameNode,
    deleteNode,
    reorderSwap,
    setBunnyGuid,
    setBunnyStatus,
    backfillDuration,
    clearVideo,
    getVideoRef,
    setUploadDeadline,
  },
}));

vi.mock("./bunny-stream", () => ({
  createVideo,
  getVideoStatus,
  mintTusUpload,
  deleteVideo,
}));

vi.mock("./video-attach-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./video-attach-core")>();
  return {
    ...actual,
    attachVideo,
    resolveStatus,
    markUploadInterrupted,
    extendUploadDeadline,
  };
});

import { GRACE_MS } from "./video-attach-core";
import {
  createVideoAction,
  refreshStatusAction,
  markUploadInterruptedAction,
  heartbeatUploadAction,
} from "./content-video";

const storeAndGatewayMocks = [
  getUserRole,
  isCourseTaughtBy,
  findNode,
  listSiblings,
  createNode,
  renameNode,
  deleteNode,
  reorderSwap,
  setBunnyGuid,
  setBunnyStatus,
  backfillDuration,
  clearVideo,
  getVideoRef,
  setUploadDeadline,
  createVideo,
  getVideoStatus,
  mintTusUpload,
  deleteVideo,
];

function expectNoStoreOrGatewayCalls() {
  for (const mock of storeAndGatewayMocks) {
    expect(mock).not.toHaveBeenCalled();
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionGuardMock.mockResolvedValue({ ok: false, status: 401 });
});

describe("content-video actions — unauthorized branch", () => {
  it("createVideoAction returns unauthorized and touches no store/bunny/core", async () => {
    const result = await createVideoAction({ lessonId: "l1", title: "X" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expect(attachVideo).not.toHaveBeenCalled();
    expectNoStoreOrGatewayCalls();
  });

  it("refreshStatusAction returns unauthorized and touches no store/bunny/core", async () => {
    const result = await refreshStatusAction({ lessonId: "l1" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expect(resolveStatus).not.toHaveBeenCalled();
    expectNoStoreOrGatewayCalls();
  });

  it("markUploadInterruptedAction returns unauthorized and touches no store/bunny/core", async () => {
    const result = await markUploadInterruptedAction({ lessonId: "l1" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expect(markUploadInterrupted).not.toHaveBeenCalled();
    expectNoStoreOrGatewayCalls();
  });

  it("heartbeatUploadAction returns unauthorized and touches no store/bunny/core", async () => {
    const result = await heartbeatUploadAction({ lessonId: "l1" });

    expect(result).toEqual({ ok: false, reason: "unauthorized" });
    expect(extendUploadDeadline).not.toHaveBeenCalled();
    expectNoStoreOrGatewayCalls();
  });
});

describe("content-video actions — authorized wiring", () => {
  it("createVideoAction passes guard.user.id as actorUserId and wires attachVideo + mintTusUpload", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "user-1" } });
    attachVideo.mockResolvedValue({ ok: true, guid: "g1" });
    mintTusUpload.mockReturnValue({
      ok: true,
      endpoint: "https://video.bunnycdn.com/tusupload",
      libraryId: "lib1",
      guid: "g1",
      signature: "sig",
      expiration: 123,
    });

    const before = Date.now();
    const result = await createVideoAction({ lessonId: "l1", title: "X" });
    const after = Date.now();

    expect(attachVideo).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ actorUserId: "user-1", lessonId: "l1", title: "X" }),
    );
    expect(mintTusUpload).toHaveBeenCalledWith("g1");
    expect(setUploadDeadline).toHaveBeenCalledTimes(1);
    const [deadlineLessonId, deadlineDate] = setUploadDeadline.mock.calls[0];
    expect(deadlineLessonId).toBe("l1");
    expect(deadlineDate.getTime()).not.toBe(123 * 1000);
    expect(deadlineDate.getTime()).toBeGreaterThanOrEqual(before + GRACE_MS);
    expect(deadlineDate.getTime()).toBeLessThanOrEqual(after + GRACE_MS);
    expect(result).toEqual({
      ok: true,
      guid: "g1",
      upload: {
        ok: true,
        endpoint: "https://video.bunnycdn.com/tusupload",
        libraryId: "lib1",
        guid: "g1",
        signature: "sig",
        expiration: 123,
      },
    });
  });

  it("createVideoAction returns misconfigured but still seeds a future upload deadline before minting when mintTusUpload fails", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "user-1" } });
    attachVideo.mockResolvedValue({ ok: true, guid: "g1" });
    mintTusUpload.mockReturnValue({ ok: false, reason: "misconfigured" });

    const before = Date.now();
    const result = await createVideoAction({ lessonId: "l1", title: "X" });
    const after = Date.now();

    expect(result).toEqual({ ok: false, reason: "misconfigured" });
    // The deadline is seeded BEFORE the mint attempt (to close the re-upload
    // race), so a mint failure no longer leaves bunnyUploadExpiresAt
    // null-forever: the expiry floor can still fire ~GRACE_MS later even if
    // the client's best-effort markUploadInterrupted call never lands.
    expect(setUploadDeadline).toHaveBeenCalledTimes(1);
    const [lessonId, deadlineDate] = setUploadDeadline.mock.calls[0];
    expect(lessonId).toBe("l1");
    expect(deadlineDate.getTime()).toBeGreaterThanOrEqual(before + GRACE_MS);
    expect(deadlineDate.getTime()).toBeLessThanOrEqual(after + GRACE_MS);
  });

  it("createVideoAction best-effort deletes the prior orphaned guid when re-uploading over an existing video", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "user-1" } });
    getVideoRef.mockResolvedValue({
      type: "lesson",
      courseId: "c1",
      bunnyVideoId: "old-guid",
      bunnyStatus: "errored",
      bunnyUploadExpiresAt: null,
    });
    attachVideo.mockResolvedValue({ ok: true, guid: "new-guid" });
    mintTusUpload.mockReturnValue({
      ok: true,
      endpoint: "https://video.bunnycdn.com/tusupload",
      libraryId: "lib1",
      guid: "new-guid",
      signature: "sig",
      expiration: 123,
    });
    deleteVideo.mockResolvedValue({ ok: true });

    const result = await createVideoAction({ lessonId: "l1", title: "X" });

    expect(deleteVideo).toHaveBeenCalledTimes(1);
    expect(deleteVideo).toHaveBeenCalledWith("old-guid");
    expect(result.ok).toBe(true);
    // Race guard: the fresh deadline must be written BEFORE deleteVideo so the
    // row never sits at {uploading, stale-past-deadline} across the deleteVideo
    // network window, where a concurrent reconcile would floor it to errored.
    expect(setUploadDeadline.mock.invocationCallOrder[0]).toBeLessThan(
      deleteVideo.mock.invocationCallOrder[0],
    );
  });

  it("createVideoAction does not call deleteVideo when the lesson has no prior guid (fresh upload)", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "user-1" } });
    getVideoRef.mockResolvedValue({
      type: "lesson",
      courseId: "c1",
      bunnyVideoId: null,
      bunnyStatus: null,
      bunnyUploadExpiresAt: null,
    });
    attachVideo.mockResolvedValue({ ok: true, guid: "new-guid" });
    mintTusUpload.mockReturnValue({
      ok: true,
      endpoint: "https://video.bunnycdn.com/tusupload",
      libraryId: "lib1",
      guid: "new-guid",
      signature: "sig",
      expiration: 123,
    });

    await createVideoAction({ lessonId: "l1", title: "X" });

    expect(deleteVideo).not.toHaveBeenCalled();
  });

  it("createVideoAction does not delete the prior guid when attachVideo refuses (unauthorized re-upload)", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "user-1" } });
    getVideoRef.mockResolvedValue({
      type: "lesson",
      courseId: "c1",
      bunnyVideoId: "old-guid",
      bunnyStatus: "errored",
      bunnyUploadExpiresAt: null,
    });
    attachVideo.mockResolvedValue({ ok: false, reason: "not_owner" });

    const result = await createVideoAction({ lessonId: "l1", title: "X" });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(deleteVideo).not.toHaveBeenCalled();
  });

  it("createVideoAction still cleans up the prior orphaned guid even when mintTusUpload fails (new guid already attached)", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "user-1" } });
    getVideoRef.mockResolvedValue({
      type: "lesson",
      courseId: "c1",
      bunnyVideoId: "old-guid",
      bunnyStatus: "errored",
      bunnyUploadExpiresAt: null,
    });
    attachVideo.mockResolvedValue({ ok: true, guid: "new-guid" });
    mintTusUpload.mockReturnValue({ ok: false, reason: "misconfigured" });
    deleteVideo.mockResolvedValue({ ok: true });

    const result = await createVideoAction({ lessonId: "l1", title: "X" });

    expect(result).toEqual({ ok: false, reason: "misconfigured" });
    expect(deleteVideo).toHaveBeenCalledWith("old-guid");
  });

  it("refreshStatusAction passes guard.user.id as actorUserId to resolveStatus", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "user-1" } });
    resolveStatus.mockResolvedValue({ ok: true, status: "finished", durationSeconds: 42 });

    const result = await refreshStatusAction({ lessonId: "l1" });

    expect(resolveStatus).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ actorUserId: "user-1", lessonId: "l1", now: expect.any(Date) }),
    );
    expect(result).toEqual({ ok: true, status: "finished", durationSeconds: 42 });
  });

  it("markUploadInterruptedAction passes guard.user.id as actorUserId to markUploadInterrupted", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "user-1" } });
    markUploadInterrupted.mockResolvedValue({ ok: true });

    const result = await markUploadInterruptedAction({ lessonId: "l1" });

    expect(markUploadInterrupted).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ actorUserId: "user-1", lessonId: "l1", now: expect.any(Date) }),
    );
    expect(result).toEqual({ ok: true });
  });

  it("heartbeatUploadAction passes guard.user.id as actorUserId to extendUploadDeadline", async () => {
    sessionGuardMock.mockResolvedValue({ ok: true, user: { id: "user-1" } });
    extendUploadDeadline.mockResolvedValue({ ok: true });

    const result = await heartbeatUploadAction({ lessonId: "l1" });

    expect(extendUploadDeadline).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ actorUserId: "user-1", lessonId: "l1", now: expect.any(Date) }),
    );
    expect(result).toEqual({ ok: true });
  });
});
