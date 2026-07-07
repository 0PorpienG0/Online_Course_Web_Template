import { describe, it, expect } from "vitest";
import {
  attachVideo,
  resolveStatus,
  applyExpiryFloor,
  markUploadInterrupted,
  extendUploadDeadline,
  GRACE_MS,
} from "./video-attach-core";
import type { VideoAttachStores, BunnyVideoGateway } from "./video-attach-core";
import type { NodeRow, LessonVideoRef, Role, LessonVideoStatus } from "./types";

// T5-core (PR-3A): pure admin lesson-video attach + status-resolve. Mirrors
// content-node-core.test.ts's fake style: plain objects with call-tracking
// arrays so refusal paths can assert ZERO downstream calls (the
// security-critical property: a refused caller never reaches Bunny or a
// store write).

function makeStores(opts: {
  role?: Role | null;
  nodes?: Record<string, NodeRow | undefined>;
  videoRefs?: Record<string, LessonVideoRef | undefined>;
  ownedCourseIds?: string[];
  createVideoResult?: Awaited<ReturnType<BunnyVideoGateway["createVideo"]>>;
  getVideoStatusResult?: Awaited<ReturnType<BunnyVideoGateway["getVideoStatus"]>>;
}): {
  stores: VideoAttachStores;
  roleCalls: { count: number };
  createVideoCalls: string[];
  getVideoStatusCalls: string[];
  setBunnyGuidCalls: Array<{ nodeId: string; bunnyVideoId: string }>;
  setBunnyStatusCalls: Array<{ nodeId: string; bunnyStatus: LessonVideoStatus }>;
  backfillDurationCalls: Array<{ nodeId: string; durationSeconds: number }>;
  setUploadDeadlineCalls: Array<{ nodeId: string; expiresAt: Date }>;
} {
  const roleCalls = { count: 0 };
  const createVideoCalls: string[] = [];
  const getVideoStatusCalls: string[] = [];
  const setBunnyGuidCalls: Array<{ nodeId: string; bunnyVideoId: string }> = [];
  const setBunnyStatusCalls: Array<{ nodeId: string; bunnyStatus: LessonVideoStatus }> = [];
  const backfillDurationCalls: Array<{ nodeId: string; durationSeconds: number }> = [];
  const setUploadDeadlineCalls: Array<{ nodeId: string; expiresAt: Date }> = [];

  const stores: VideoAttachStores = {
    roleStore: {
      async getUserRole() {
        roleCalls.count++;
        return opts.role ?? null;
      },
    },
    courseStore: {
      async isCourseTaughtBy(courseId: string) {
        return (opts.ownedCourseIds ?? []).includes(courseId);
      },
    },
    nodeStore: {
      async findNode(nodeId: string) {
        return opts.nodes?.[nodeId] ?? null;
      },
      async getVideoRef(nodeId: string) {
        return opts.videoRefs?.[nodeId] ?? null;
      },
      async setBunnyGuid(nodeId: string, bunnyVideoId: string) {
        setBunnyGuidCalls.push({ nodeId, bunnyVideoId });
      },
      async setBunnyStatus(nodeId: string, bunnyStatus: LessonVideoStatus) {
        setBunnyStatusCalls.push({ nodeId, bunnyStatus });
      },
      async backfillDuration(nodeId: string, durationSeconds: number) {
        backfillDurationCalls.push({ nodeId, durationSeconds });
      },
      async setUploadDeadline(nodeId: string, expiresAt: Date) {
        setUploadDeadlineCalls.push({ nodeId, expiresAt });
        const ref = opts.videoRefs?.[nodeId];
        if (ref) {
          ref.bunnyUploadExpiresAt = expiresAt;
        }
      },
      async clearVideo() {
        // unused by video-attach-core
      },
    },
    bunny: {
      async createVideo(title: string) {
        createVideoCalls.push(title);
        return opts.createVideoResult ?? { ok: true, guid: "bunny-guid-1" };
      },
      async getVideoStatus(guid: string) {
        getVideoStatusCalls.push(guid);
        return opts.getVideoStatusResult ?? { ok: true, status: "processing", durationSeconds: null };
      },
    },
  };

  return {
    stores,
    roleCalls,
    createVideoCalls,
    getVideoStatusCalls,
    setBunnyGuidCalls,
    setBunnyStatusCalls,
    backfillDurationCalls,
    setUploadDeadlineCalls,
  };
}

const lesson1: NodeRow = { id: "lesson-1", courseId: "course-1", parentId: "section-1", type: "lesson" };
const container1: NodeRow = { id: "section-1", courseId: "course-1", parentId: null, type: "container" };

// Fixed "now" for resolveStatus regression tests below — none of these cases
// care about the expiry floor, so any stable Date works.
const FIXED_NOW = new Date("2026-01-01T00:00:00.000Z");

describe("attachVideo", () => {
  it("admin -> ok:true, createVideo called once, guid+status persisted", async () => {
    const { stores, createVideoCalls, setBunnyGuidCalls, setBunnyStatusCalls } = makeStores({
      role: "admin",
      nodes: { "lesson-1": lesson1 },
      createVideoResult: { ok: true, guid: "bunny-guid-9" },
    });

    const result = await attachVideo(stores, {
      actorUserId: "admin-1",
      lessonId: "lesson-1",
      title: "Intro Video",
    });

    expect(result).toEqual({ ok: true, guid: "bunny-guid-9" });
    expect(createVideoCalls).toEqual(["Intro Video"]);
    expect(setBunnyGuidCalls).toEqual([{ nodeId: "lesson-1", bunnyVideoId: "bunny-guid-9" }]);
    expect(setBunnyStatusCalls).toEqual([{ nodeId: "lesson-1", bunnyStatus: "uploading" }]);
  });

  it("owner teacher -> ok:true, createVideo called once", async () => {
    const { stores, createVideoCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      nodes: { "lesson-1": lesson1 },
    });

    const result = await attachVideo(stores, {
      actorUserId: "teacher-1",
      lessonId: "lesson-1",
      title: "Intro Video",
    });

    expect(result).toEqual({ ok: true, guid: "bunny-guid-1" });
    expect(createVideoCalls).toHaveLength(1);
  });

  it("non-owner teacher -> not_owner, createVideo NOT called, no writes", async () => {
    const { stores, createVideoCalls, setBunnyGuidCalls, setBunnyStatusCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: [],
      nodes: { "lesson-1": lesson1 },
    });

    const result = await attachVideo(stores, {
      actorUserId: "teacher-1",
      lessonId: "lesson-1",
      title: "Intro Video",
    });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(createVideoCalls).toHaveLength(0);
    expect(setBunnyGuidCalls).toHaveLength(0);
    expect(setBunnyStatusCalls).toHaveLength(0);
  });

  it("student -> not_staff, zero bunny calls", async () => {
    const { stores, createVideoCalls } = makeStores({
      role: "student",
      nodes: { "lesson-1": lesson1 },
    });

    const result = await attachVideo(stores, {
      actorUserId: "student-1",
      lessonId: "lesson-1",
      title: "Intro Video",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(createVideoCalls).toHaveLength(0);
  });

  it("null role -> not_staff, zero bunny calls", async () => {
    const { stores, createVideoCalls } = makeStores({
      role: null,
      nodes: { "lesson-1": lesson1 },
    });

    const result = await attachVideo(stores, {
      actorUserId: "ghost",
      lessonId: "lesson-1",
      title: "Intro Video",
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(createVideoCalls).toHaveLength(0);
  });

  it("findNode null -> not_found, zero bunny calls", async () => {
    const { stores, createVideoCalls } = makeStores({ role: "admin", nodes: {} });

    const result = await attachVideo(stores, {
      actorUserId: "admin-1",
      lessonId: "ghost",
      title: "Intro Video",
    });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(createVideoCalls).toHaveLength(0);
  });

  it("node.type is container, not lesson -> not_found, zero bunny calls", async () => {
    const { stores, createVideoCalls } = makeStores({
      role: "admin",
      nodes: { "section-1": container1 },
    });

    const result = await attachVideo(stores, {
      actorUserId: "admin-1",
      lessonId: "section-1",
      title: "Intro Video",
    });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(createVideoCalls).toHaveLength(0);
  });

  it("empty title -> invalid_input, getUserRole NOT called", async () => {
    const { stores, roleCalls, createVideoCalls } = makeStores({ role: "admin" });

    const result = await attachVideo(stores, {
      actorUserId: "admin-1",
      lessonId: "lesson-1",
      title: "   ",
    });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createVideoCalls).toHaveLength(0);
  });

  it("empty lessonId -> invalid_input, getUserRole NOT called", async () => {
    const { stores, roleCalls, createVideoCalls } = makeStores({ role: "admin" });

    const result = await attachVideo(stores, {
      actorUserId: "admin-1",
      lessonId: "   ",
      title: "Intro Video",
    });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createVideoCalls).toHaveLength(0);
  });

  it("bunny.createVideo returns ok:false -> bunny_error, setBunnyGuid NOT called", async () => {
    const { stores, setBunnyGuidCalls, setBunnyStatusCalls } = makeStores({
      role: "admin",
      nodes: { "lesson-1": lesson1 },
      createVideoResult: { ok: false, reason: "bunny_error", status: 500 },
    });

    const result = await attachVideo(stores, {
      actorUserId: "admin-1",
      lessonId: "lesson-1",
      title: "Intro Video",
    });

    expect(result).toEqual({ ok: false, reason: "bunny_error" });
    expect(setBunnyGuidCalls).toHaveLength(0);
    expect(setBunnyStatusCalls).toHaveLength(0);
  });
});

describe("resolveStatus", () => {
  it("finished + duration -> setBunnyStatus(finished) + backfillDuration called, returns status+duration", async () => {
    const { stores, setBunnyStatusCalls, backfillDurationCalls, getVideoStatusCalls } = makeStores({
      role: "admin",
      videoRefs: {
        "lesson-1": { courseId: "course-1", type: "lesson", bunnyVideoId: "bunny-guid-1", bunnyStatus: "processing" },
      },
      getVideoStatusResult: { ok: true, status: "finished", durationSeconds: 342 },
    });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "lesson-1", now: FIXED_NOW });

    expect(result).toEqual({ ok: true, status: "finished", durationSeconds: 342 });
    expect(getVideoStatusCalls).toEqual(["bunny-guid-1"]);
    expect(setBunnyStatusCalls).toEqual([{ nodeId: "lesson-1", bunnyStatus: "finished" }]);
    expect(backfillDurationCalls).toEqual([{ nodeId: "lesson-1", durationSeconds: 342 }]);
  });

  it("processing -> setBunnyStatus(processing), backfillDuration NOT called, duration null", async () => {
    const { stores, setBunnyStatusCalls, backfillDurationCalls } = makeStores({
      role: "admin",
      videoRefs: {
        "lesson-1": { courseId: "course-1", type: "lesson", bunnyVideoId: "bunny-guid-1", bunnyStatus: "uploading" },
      },
      getVideoStatusResult: { ok: true, status: "processing", durationSeconds: null },
    });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "lesson-1", now: FIXED_NOW });

    expect(result).toEqual({ ok: true, status: "processing", durationSeconds: null });
    expect(setBunnyStatusCalls).toEqual([{ nodeId: "lesson-1", bunnyStatus: "processing" }]);
    expect(backfillDurationCalls).toHaveLength(0);
  });

  it("owner teacher -> ok:true", async () => {
    const { stores } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      videoRefs: {
        "lesson-1": { courseId: "course-1", type: "lesson", bunnyVideoId: "bunny-guid-1", bunnyStatus: "processing" },
      },
    });

    const result = await resolveStatus(stores, { actorUserId: "teacher-1", lessonId: "lesson-1", now: FIXED_NOW });

    expect(result.ok).toBe(true);
  });

  it("non-owner teacher -> not_owner, getVideoStatus NOT called, no writes", async () => {
    const { stores, getVideoStatusCalls, setBunnyStatusCalls, backfillDurationCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: [],
      videoRefs: {
        "lesson-1": { courseId: "course-1", type: "lesson", bunnyVideoId: "bunny-guid-1", bunnyStatus: "processing" },
      },
    });

    const result = await resolveStatus(stores, { actorUserId: "teacher-1", lessonId: "lesson-1", now: FIXED_NOW });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(getVideoStatusCalls).toHaveLength(0);
    expect(setBunnyStatusCalls).toHaveLength(0);
    expect(backfillDurationCalls).toHaveLength(0);
  });

  it("student -> not_staff, zero bunny calls", async () => {
    const { stores, getVideoStatusCalls } = makeStores({
      role: "student",
      videoRefs: {
        "lesson-1": { courseId: "course-1", type: "lesson", bunnyVideoId: "bunny-guid-1", bunnyStatus: "processing" },
      },
    });

    const result = await resolveStatus(stores, { actorUserId: "student-1", lessonId: "lesson-1", now: FIXED_NOW });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(getVideoStatusCalls).toHaveLength(0);
  });

  it("getVideoRef null -> not_found, zero bunny calls", async () => {
    const { stores, getVideoStatusCalls } = makeStores({ role: "admin", videoRefs: {} });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "ghost", now: FIXED_NOW });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(getVideoStatusCalls).toHaveLength(0);
  });

  it("ref.type is container, not lesson -> not_found, zero bunny calls", async () => {
    const { stores, getVideoStatusCalls } = makeStores({
      role: "admin",
      videoRefs: {
        "section-1": { courseId: "course-1", type: "container", bunnyVideoId: null, bunnyStatus: null },
      },
    });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "section-1", now: FIXED_NOW });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(getVideoStatusCalls).toHaveLength(0);
  });

  it("ref.bunnyVideoId null -> not_found, getVideoStatus NOT called", async () => {
    const { stores, getVideoStatusCalls } = makeStores({
      role: "admin",
      videoRefs: {
        "lesson-1": { courseId: "course-1", type: "lesson", bunnyVideoId: null, bunnyStatus: null },
      },
    });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "lesson-1", now: FIXED_NOW });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(getVideoStatusCalls).toHaveLength(0);
  });

  it("bunny.getVideoStatus returns ok:false -> bunny_error, no writes", async () => {
    const { stores, setBunnyStatusCalls, backfillDurationCalls } = makeStores({
      role: "admin",
      videoRefs: {
        "lesson-1": { courseId: "course-1", type: "lesson", bunnyVideoId: "bunny-guid-1", bunnyStatus: "processing" },
      },
      getVideoStatusResult: { ok: false, reason: "bunny_error", status: 500 },
    });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "lesson-1", now: FIXED_NOW });

    expect(result).toEqual({ ok: false, reason: "bunny_error" });
    expect(setBunnyStatusCalls).toHaveLength(0);
    expect(backfillDurationCalls).toHaveLength(0);
  });

  it("empty lessonId -> invalid_input, getUserRole NOT called", async () => {
    const { stores, roleCalls, getVideoStatusCalls } = makeStores({ role: "admin" });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "   ", now: FIXED_NOW });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(getVideoStatusCalls).toHaveLength(0);
  });

  it("uploading + expiresAt in the past -> floored to errored, persisted + returned", async () => {
    const past = new Date("2020-01-01T00:00:00.000Z");
    const now = new Date("2026-01-01T00:00:00.000Z");
    const { stores, setBunnyStatusCalls } = makeStores({
      role: "admin",
      videoRefs: {
        "lesson-1": {
          courseId: "course-1",
          type: "lesson",
          bunnyVideoId: "bunny-guid-1",
          bunnyStatus: "uploading",
          bunnyUploadExpiresAt: past,
        },
      },
      getVideoStatusResult: { ok: true, status: "uploading", durationSeconds: null },
    });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "lesson-1", now });

    expect(result).toEqual({ ok: true, status: "errored", durationSeconds: null });
    expect(setBunnyStatusCalls).toEqual([{ nodeId: "lesson-1", bunnyStatus: "errored" }]);
  });

  it("uploading + expiresAt in the future -> stays uploading, persisted + returned", async () => {
    const future = new Date("2099-01-01T00:00:00.000Z");
    const now = new Date("2026-01-01T00:00:00.000Z");
    const { stores, setBunnyStatusCalls } = makeStores({
      role: "admin",
      videoRefs: {
        "lesson-1": {
          courseId: "course-1",
          type: "lesson",
          bunnyVideoId: "bunny-guid-1",
          bunnyStatus: "uploading",
          bunnyUploadExpiresAt: future,
        },
      },
      getVideoStatusResult: { ok: true, status: "uploading", durationSeconds: null },
    });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "lesson-1", now });

    expect(result).toEqual({ ok: true, status: "uploading", durationSeconds: null });
    expect(setBunnyStatusCalls).toEqual([{ nodeId: "lesson-1", bunnyStatus: "uploading" }]);
  });
});

describe("applyExpiryFloor", () => {
  const past = new Date("2020-01-01T00:00:00.000Z");
  const future = new Date("2099-01-01T00:00:00.000Z");
  const now = new Date("2026-01-01T00:00:00.000Z");

  it("uploading + expiresAt in the past + storedStatus not errored -> errored", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "uploading",
      storedStatus: "uploading",
      expiresAt: past,
      now,
    });

    expect(result).toBe("errored");
  });

  it("uploading + expiresAt in the future -> uploading", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "uploading",
      storedStatus: "uploading",
      expiresAt: future,
      now,
    });

    expect(result).toBe("uploading");
  });

  it("uploading + expiresAt null -> uploading", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "uploading",
      storedStatus: "uploading",
      expiresAt: null,
      now,
    });

    expect(result).toBe("uploading");
  });

  it("uploading + storedStatus errored (sticky) + expiresAt in the future -> errored", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "uploading",
      storedStatus: "errored",
      expiresAt: future,
      now,
    });

    expect(result).toBe("errored");
  });

  it("processing -> processing (pass-through, even past deadline)", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "processing",
      storedStatus: "uploading",
      expiresAt: past,
      now,
    });

    expect(result).toBe("processing");
  });

  it("finished + expiresAt in the past -> finished (kept, slow-but-completed upload)", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "finished",
      storedStatus: "uploading",
      expiresAt: past,
      now,
    });

    expect(result).toBe("finished");
  });

  it("errored -> errored", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "errored",
      storedStatus: "uploading",
      expiresAt: past,
      now,
    });

    expect(result).toBe("errored");
  });
});

describe("markUploadInterrupted", () => {
  it("admin -> ok:true, setUploadDeadline called once with the given now", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: "admin",
      nodes: { "lesson-1": lesson1 },
    });

    const result = await markUploadInterrupted(stores, {
      actorUserId: "admin-1",
      lessonId: "lesson-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: true });
    expect(setUploadDeadlineCalls).toEqual([{ nodeId: "lesson-1", expiresAt: FIXED_NOW }]);
  });

  it("owner teacher -> ok:true, one setUploadDeadline call", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      nodes: { "lesson-1": lesson1 },
    });

    const result = await markUploadInterrupted(stores, {
      actorUserId: "teacher-1",
      lessonId: "lesson-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: true });
    expect(setUploadDeadlineCalls).toHaveLength(1);
  });

  it("non-owner teacher -> not_owner, setUploadDeadline NOT called", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: [],
      nodes: { "lesson-1": lesson1 },
    });

    const result = await markUploadInterrupted(stores, {
      actorUserId: "teacher-1",
      lessonId: "lesson-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });

  it("student -> not_staff, zero setUploadDeadline calls", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: "student",
      nodes: { "lesson-1": lesson1 },
    });

    const result = await markUploadInterrupted(stores, {
      actorUserId: "student-1",
      lessonId: "lesson-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });

  it("null role -> not_staff, zero setUploadDeadline calls", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: null,
      nodes: { "lesson-1": lesson1 },
    });

    const result = await markUploadInterrupted(stores, {
      actorUserId: "ghost",
      lessonId: "lesson-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });

  it("findNode null -> not_found, setUploadDeadline NOT called", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({ role: "admin", nodes: {} });

    const result = await markUploadInterrupted(stores, {
      actorUserId: "admin-1",
      lessonId: "ghost",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });

  it("node.type is container, not lesson -> not_found, setUploadDeadline NOT called", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: "admin",
      nodes: { "section-1": container1 },
    });

    const result = await markUploadInterrupted(stores, {
      actorUserId: "admin-1",
      lessonId: "section-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });

  it("empty lessonId -> invalid_input, getUserRole NOT called, setUploadDeadline NOT called", async () => {
    const { stores, roleCalls, setUploadDeadlineCalls } = makeStores({ role: "admin" });

    const result = await markUploadInterrupted(stores, {
      actorUserId: "admin-1",
      lessonId: "   ",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });
});

describe("markUploadInterrupted + resolveStatus composition (safety-critical regression)", () => {
  // The whole point of markUploadInterrupted: tightening the deadline to
  // "now" can NEVER cause a false failure on an upload whose bytes actually
  // reached Bunny. A lesson id shared between `nodes` (for
  // markUploadInterrupted's findNode) and `videoRefs` (for resolveStatus's
  // getVideoRef) lets the fake's mutating setUploadDeadline feed directly
  // into the later resolveStatus call, proving the two compose safely.
  const T = new Date("2026-01-01T00:00:00.000Z");
  const T_LATER = new Date("2026-01-01T00:10:00.000Z");
  const FUTURE_DEADLINE = new Date("2099-01-01T00:00:00.000Z");

  it("Bunny reports finished after the tightened deadline -> status stays finished, NOT errored", async () => {
    const { stores } = makeStores({
      role: "admin",
      nodes: { "lesson-1": lesson1 },
      videoRefs: {
        "lesson-1": {
          courseId: "course-1",
          type: "lesson",
          bunnyVideoId: "bunny-guid-1",
          bunnyStatus: "uploading",
          bunnyUploadExpiresAt: FUTURE_DEADLINE,
        },
      },
      getVideoStatusResult: { ok: true, status: "finished", durationSeconds: 100 },
    });

    const interrupted = await markUploadInterrupted(stores, {
      actorUserId: "admin-1",
      lessonId: "lesson-1",
      now: T,
    });
    expect(interrupted).toEqual({ ok: true });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "lesson-1", now: T_LATER });

    expect(result).toEqual({ ok: true, status: "finished", durationSeconds: 100 });
  });

  it("Bunny reports processing after the tightened deadline -> status stays processing, NOT errored", async () => {
    const { stores } = makeStores({
      role: "admin",
      nodes: { "lesson-1": lesson1 },
      videoRefs: {
        "lesson-1": {
          courseId: "course-1",
          type: "lesson",
          bunnyVideoId: "bunny-guid-1",
          bunnyStatus: "uploading",
          bunnyUploadExpiresAt: FUTURE_DEADLINE,
        },
      },
      getVideoStatusResult: { ok: true, status: "processing", durationSeconds: null },
    });

    const interrupted = await markUploadInterrupted(stores, {
      actorUserId: "admin-1",
      lessonId: "lesson-1",
      now: T,
    });
    expect(interrupted).toEqual({ ok: true });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "lesson-1", now: T_LATER });

    expect(result).toEqual({ ok: true, status: "processing", durationSeconds: null });
  });

  it("contrast: Bunny still reports uploading past the tightened deadline -> floored to errored", async () => {
    const { stores } = makeStores({
      role: "admin",
      nodes: { "lesson-1": lesson1 },
      videoRefs: {
        "lesson-1": {
          courseId: "course-1",
          type: "lesson",
          bunnyVideoId: "bunny-guid-1",
          bunnyStatus: "uploading",
          bunnyUploadExpiresAt: FUTURE_DEADLINE,
        },
      },
      getVideoStatusResult: { ok: true, status: "uploading", durationSeconds: null },
    });

    const interrupted = await markUploadInterrupted(stores, {
      actorUserId: "admin-1",
      lessonId: "lesson-1",
      now: T,
    });
    expect(interrupted).toEqual({ ok: true });

    const result = await resolveStatus(stores, { actorUserId: "admin-1", lessonId: "lesson-1", now: T_LATER });

    expect(result).toEqual({ ok: true, status: "errored", durationSeconds: null });
  });
});

describe("extendUploadDeadline", () => {
  it("admin -> ok:true, setUploadDeadline called once with now+GRACE_MS", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: "admin",
      nodes: { "lesson-1": lesson1 },
    });

    const result = await extendUploadDeadline(stores, {
      actorUserId: "admin-1",
      lessonId: "lesson-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: true });
    expect(setUploadDeadlineCalls).toEqual([
      { nodeId: "lesson-1", expiresAt: new Date(FIXED_NOW.getTime() + GRACE_MS) },
    ]);
  });

  it("owner teacher -> ok:true, one setUploadDeadline call", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: ["course-1"],
      nodes: { "lesson-1": lesson1 },
    });

    const result = await extendUploadDeadline(stores, {
      actorUserId: "teacher-1",
      lessonId: "lesson-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: true });
    expect(setUploadDeadlineCalls).toHaveLength(1);
  });

  it("non-owner teacher -> not_owner, setUploadDeadline NOT called", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: "teacher",
      ownedCourseIds: [],
      nodes: { "lesson-1": lesson1 },
    });

    const result = await extendUploadDeadline(stores, {
      actorUserId: "teacher-1",
      lessonId: "lesson-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "not_owner" });
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });

  it("student -> not_staff, zero setUploadDeadline calls", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: "student",
      nodes: { "lesson-1": lesson1 },
    });

    const result = await extendUploadDeadline(stores, {
      actorUserId: "student-1",
      lessonId: "lesson-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });

  it("null role -> not_staff, zero setUploadDeadline calls", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: null,
      nodes: { "lesson-1": lesson1 },
    });

    const result = await extendUploadDeadline(stores, {
      actorUserId: "ghost",
      lessonId: "lesson-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });

  it("findNode null -> not_found, setUploadDeadline NOT called", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({ role: "admin", nodes: {} });

    const result = await extendUploadDeadline(stores, {
      actorUserId: "admin-1",
      lessonId: "ghost",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });

  it("node.type is container, not lesson -> not_found, setUploadDeadline NOT called", async () => {
    const { stores, setUploadDeadlineCalls } = makeStores({
      role: "admin",
      nodes: { "section-1": container1 },
    });

    const result = await extendUploadDeadline(stores, {
      actorUserId: "admin-1",
      lessonId: "section-1",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });

  it("empty lessonId -> invalid_input, getUserRole NOT called, setUploadDeadline NOT called", async () => {
    const { stores, roleCalls, setUploadDeadlineCalls } = makeStores({ role: "admin" });

    const result = await extendUploadDeadline(stores, {
      actorUserId: "admin-1",
      lessonId: "   ",
      now: FIXED_NOW,
    });

    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(setUploadDeadlineCalls).toHaveLength(0);
  });
});

describe("extendUploadDeadline + applyExpiryFloor composition", () => {
  // Proves the liveness semantics end-to-end: extending sets the deadline to
  // now+GRACE_MS. A poll before that deadline lapses with a live "uploading"
  // read passes through untouched; a poll after it lapses floors to
  // "errored". A live "finished"/"processing" always passes straight through
  // regardless of the deadline or a stale stored "errored" — completed
  // uploads can never be resurrected into a false failure.
  const now = new Date("2026-01-01T00:00:00.000Z");
  const deadline = new Date(now.getTime() + GRACE_MS);

  it("poll before lapse (now <= deadline) + live uploading -> stays uploading", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "uploading",
      storedStatus: "uploading",
      expiresAt: deadline,
      now: deadline,
    });

    expect(result).toBe("uploading");
  });

  it("poll after lapse (now > deadline) + live uploading -> flips to errored", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "uploading",
      storedStatus: "uploading",
      expiresAt: deadline,
      now: new Date(deadline.getTime() + 1),
    });

    expect(result).toBe("errored");
  });

  it("live finished past the deadline, even over stored errored -> passes through as finished", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "finished",
      storedStatus: "errored",
      expiresAt: deadline,
      now: new Date(deadline.getTime() + 1),
    });

    expect(result).toBe("finished");
  });

  it("live processing past the deadline, even over stored errored -> passes through as processing", () => {
    const result = applyExpiryFloor({
      bunnyStatus: "processing",
      storedStatus: "errored",
      expiresAt: deadline,
      now: new Date(deadline.getTime() + 1),
    });

    expect(result).toBe("processing");
  });
});
