// T9 (PERF-A) — on-load reconcile for non-terminal lessons.
//
// Mocks prisma.contentNode.findMany/update and bunny-stream's getVideoStatus
// so we can assert the PERF skip rule (zero Bunny calls when nothing is
// non-terminal) and the self-heal write/no-write branches without touching a
// real DB or network. Mirrors the mocking idiom in ./stores.test.ts.

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/shared/db/client", () => ({
  prisma: { contentNode: { findMany: vi.fn(), update: vi.fn() } },
}));
vi.mock("./bunny-stream", () => ({ getVideoStatus: vi.fn() }));

import { getAdminCourseTree } from "./course-tree";
import { prisma } from "@/shared/db/client";
import { getVideoStatus } from "./bunny-stream";

type MockNode = {
  id: string;
  parentId: string | null;
  order: number;
  title: string;
  bunnyVideoId: string | null;
  bunnyStatus: string | null;
  durationSeconds?: number | null;
  bunnyUploadExpiresAt?: Date | null;
  published?: boolean;
};

function mockFindMany(nodes: MockNode[]) {
  (prisma.contentNode.findMany as ReturnType<typeof vi.fn>).mockResolvedValueOnce(nodes);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getAdminCourseTree — T9 reconcile", () => {
  it("skip rule: terminal/null/no-guid lessons never call getVideoStatus, tree returned as-is", async () => {
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      { id: "l-finished", parentId: "sec-1", order: 0, title: "Finished", bunnyVideoId: "g-finished", bunnyStatus: "finished" },
      { id: "l-errored", parentId: "sec-1", order: 1, title: "Errored", bunnyVideoId: "g-errored", bunnyStatus: "errored" },
      { id: "l-null", parentId: "sec-1", order: 2, title: "Null status", bunnyVideoId: "g-null", bunnyStatus: null },
      { id: "l-no-guid", parentId: "sec-1", order: 3, title: "No guid, processing", bunnyVideoId: null, bunnyStatus: "processing" },
    ]);

    const tree = await getAdminCourseTree("course-1");

    expect(getVideoStatus).not.toHaveBeenCalled();
    expect(prisma.contentNode.update).not.toHaveBeenCalled();
    expect(tree.sections).toHaveLength(1);
    expect(tree.sections[0].lessons.map((l) => l.bunnyStatus)).toEqual([
      "finished",
      "errored",
      null,
      "processing",
    ]);
  });

  it("non-terminal reconciles to finished: persists bunnyStatus + durationSeconds, reflects in returned tree", async () => {
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      { id: "l-1", parentId: "sec-1", order: 0, title: "Lesson 1", bunnyVideoId: "g1", bunnyStatus: "processing" },
    ]);
    (getVideoStatus as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: "finished",
      durationSeconds: 123,
    });

    const tree = await getAdminCourseTree("course-1");

    expect(getVideoStatus).toHaveBeenCalledTimes(1);
    expect(getVideoStatus).toHaveBeenCalledWith("g1");
    expect(prisma.contentNode.update).toHaveBeenCalledTimes(1);
    expect(prisma.contentNode.update).toHaveBeenCalledWith({
      where: { id: "l-1" },
      data: { bunnyStatus: "finished", durationSeconds: 123 },
    });
    expect(tree.sections[0].lessons[0].bunnyStatus).toBe("finished");
  });

  it("non-terminal unchanged: getVideoStatus returns same status -> no update call", async () => {
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      { id: "l-1", parentId: "sec-1", order: 0, title: "Lesson 1", bunnyVideoId: "g1", bunnyStatus: "uploading" },
    ]);
    (getVideoStatus as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: "uploading",
      durationSeconds: null,
    });

    const tree = await getAdminCourseTree("course-1");

    expect(getVideoStatus).toHaveBeenCalledTimes(1);
    expect(prisma.contentNode.update).not.toHaveBeenCalled();
    expect(tree.sections[0].lessons[0].bunnyStatus).toBe("uploading");
  });

  it("non-terminal -> processing (no duration): update omits durationSeconds key", async () => {
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      { id: "l-1", parentId: "sec-1", order: 0, title: "Lesson 1", bunnyVideoId: "g1", bunnyStatus: "uploading" },
    ]);
    (getVideoStatus as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: "processing",
      durationSeconds: null,
    });

    const tree = await getAdminCourseTree("course-1");

    expect(prisma.contentNode.update).toHaveBeenCalledTimes(1);
    const call = (prisma.contentNode.update as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(call).toEqual({ where: { id: "l-1" }, data: { bunnyStatus: "processing" } });
    expect("durationSeconds" in call.data).toBe(false);
    expect(tree.sections[0].lessons[0].bunnyStatus).toBe("processing");
  });

  it("misconfigured/bunny_error: no update, tree unchanged, never throws", async () => {
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      { id: "l-1", parentId: "sec-1", order: 0, title: "Lesson 1", bunnyVideoId: "g1", bunnyStatus: "processing" },
    ]);
    (getVideoStatus as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      reason: "misconfigured",
    });

    const tree = await getAdminCourseTree("course-1");

    expect(prisma.contentNode.update).not.toHaveBeenCalled();
    expect(tree.sections[0].lessons[0].bunnyStatus).toBe("processing");
  });

  it("only non-terminal lessons are queried: exactly two calls, with the right guids", async () => {
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      { id: "l-finished", parentId: "sec-1", order: 0, title: "Finished", bunnyVideoId: "g-finished", bunnyStatus: "finished" },
      { id: "l-uploading", parentId: "sec-1", order: 1, title: "Uploading", bunnyVideoId: "g-uploading", bunnyStatus: "uploading" },
      { id: "l-processing", parentId: "sec-1", order: 2, title: "Processing", bunnyVideoId: "g-processing", bunnyStatus: "processing" },
    ]);
    (getVideoStatus as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: "processing",
      durationSeconds: null,
    });

    await getAdminCourseTree("course-1");

    expect(getVideoStatus).toHaveBeenCalledTimes(2);
    const calledGuids = (getVideoStatus as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]).sort();
    expect(calledGuids).toEqual(["g-processing", "g-uploading"]);
  });

  it("T5-ui: threads durationSeconds from the fetched row into the mapped lesson", async () => {
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      {
        id: "l-1",
        parentId: "sec-1",
        order: 0,
        title: "Lesson 1",
        bunnyVideoId: "g1",
        bunnyStatus: "finished",
        durationSeconds: 123,
      },
      {
        id: "l-2",
        parentId: "sec-1",
        order: 1,
        title: "Lesson 2",
        bunnyVideoId: null,
        bunnyStatus: null,
        durationSeconds: null,
      },
    ]);

    const tree = await getAdminCourseTree("course-1");

    expect(tree.sections[0].lessons[0].durationSeconds).toBe(123);
    expect(tree.sections[0].lessons[1].durationSeconds).toBe(null);
  });

  // F11 — threads each lesson's `published` (publish/draft) flag from the
  // fetched row into the mapped AdminLessonRow. Mirrors the durationSeconds
  // threading test above.
  it("F11: threads published from the fetched row into the mapped lesson", async () => {
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null, published: true },
      {
        id: "l-published",
        parentId: "sec-1",
        order: 0,
        title: "Published lesson",
        bunnyVideoId: null,
        bunnyStatus: null,
        published: true,
      },
      {
        id: "l-draft",
        parentId: "sec-1",
        order: 1,
        title: "Draft lesson",
        bunnyVideoId: null,
        bunnyStatus: null,
        published: false,
      },
    ]);

    const tree = await getAdminCourseTree("course-1");

    expect(tree.sections[0].lessons[0].published).toBe(true);
    expect(tree.sections[0].lessons[1].published).toBe(false);
  });

  it("structural: sections and lessons nest and stay ordered ascending (pre-T9 behavior)", async () => {
    mockFindMany([
      { id: "sec-2", parentId: null, order: 1, title: "Section 2", bunnyVideoId: null, bunnyStatus: null },
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      { id: "l-1b", parentId: "sec-1", order: 1, title: "Lesson 1b", bunnyVideoId: null, bunnyStatus: null },
      { id: "l-1a", parentId: "sec-1", order: 0, title: "Lesson 1a", bunnyVideoId: null, bunnyStatus: null },
      { id: "l-2a", parentId: "sec-2", order: 0, title: "Lesson 2a", bunnyVideoId: null, bunnyStatus: null },
    ]);

    const tree = await getAdminCourseTree("course-1");

    expect(tree.sections.map((s) => s.id)).toEqual(["sec-2", "sec-1"]);
    expect(tree.sections[1].lessons.map((l) => l.id)).toEqual(["l-1b", "l-1a"]);
    expect(tree.sections[0].lessons.map((l) => l.id)).toEqual(["l-2a"]);
  });
});

// T7e — expiry floor: a lesson stuck "uploading" past its TUS signature
// deadline (bunnyUploadExpiresAt) is provably interrupted, not slow, and gets
// floored to "errored" even though Bunny itself still reports "uploading".
// The floor is gated on the LIVE Bunny status only — a lesson that actually
// reached "finished" is kept as finished even past its deadline.
describe("getAdminCourseTree — T7e expiry floor", () => {
  it("past-deadline + still uploading -> floored to errored, persisted and reflected in tree", async () => {
    const past = new Date(Date.now() - 60_000);
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      {
        id: "l-1",
        parentId: "sec-1",
        order: 0,
        title: "Lesson 1",
        bunnyVideoId: "g1",
        bunnyStatus: "uploading",
        bunnyUploadExpiresAt: past,
      },
    ]);
    (getVideoStatus as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: "uploading",
      durationSeconds: null,
    });

    const tree = await getAdminCourseTree("course-1");

    expect(prisma.contentNode.update).toHaveBeenCalledTimes(1);
    expect(prisma.contentNode.update).toHaveBeenCalledWith({
      where: { id: "l-1" },
      data: { bunnyStatus: "errored" },
    });
    expect(tree.sections[0].lessons[0].bunnyStatus).toBe("errored");
  });

  it("not-expired (future deadline) + still uploading -> no flip, no write", async () => {
    const future = new Date(Date.now() + 60_000);
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      {
        id: "l-1",
        parentId: "sec-1",
        order: 0,
        title: "Lesson 1",
        bunnyVideoId: "g1",
        bunnyStatus: "uploading",
        bunnyUploadExpiresAt: future,
      },
    ]);
    (getVideoStatus as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: "uploading",
      durationSeconds: null,
    });

    const tree = await getAdminCourseTree("course-1");

    expect(prisma.contentNode.update).not.toHaveBeenCalled();
    expect(tree.sections[0].lessons[0].bunnyStatus).toBe("uploading");
  });

  it("null deadline (never minted / legacy) + still uploading -> no flip, no write", async () => {
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      {
        id: "l-1",
        parentId: "sec-1",
        order: 0,
        title: "Lesson 1",
        bunnyVideoId: "g1",
        bunnyStatus: "uploading",
        bunnyUploadExpiresAt: null,
      },
    ]);
    (getVideoStatus as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: "uploading",
      durationSeconds: null,
    });

    const tree = await getAdminCourseTree("course-1");

    expect(prisma.contentNode.update).not.toHaveBeenCalled();
    expect(tree.sections[0].lessons[0].bunnyStatus).toBe("uploading");
  });

  it("past-deadline but Bunny reports finished -> kept finished (not errored), duration backfilled", async () => {
    const past = new Date(Date.now() - 60_000);
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      {
        id: "l-1",
        parentId: "sec-1",
        order: 0,
        title: "Lesson 1",
        bunnyVideoId: "g1",
        bunnyStatus: "uploading",
        bunnyUploadExpiresAt: past,
      },
    ]);
    (getVideoStatus as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: "finished",
      durationSeconds: 120,
    });

    const tree = await getAdminCourseTree("course-1");

    expect(prisma.contentNode.update).toHaveBeenCalledTimes(1);
    expect(prisma.contentNode.update).toHaveBeenCalledWith({
      where: { id: "l-1" },
      data: { bunnyStatus: "finished", durationSeconds: 120 },
    });
    expect(tree.sections[0].lessons[0].bunnyStatus).toBe("finished");
  });

  it("PERF regression: all lessons terminal/null -> zero Bunny calls even with bunnyUploadExpiresAt present", async () => {
    const past = new Date(Date.now() - 60_000);
    mockFindMany([
      { id: "sec-1", parentId: null, order: 0, title: "Section 1", bunnyVideoId: null, bunnyStatus: null },
      {
        id: "l-finished",
        parentId: "sec-1",
        order: 0,
        title: "Finished",
        bunnyVideoId: "g-finished",
        bunnyStatus: "finished",
        bunnyUploadExpiresAt: past,
      },
      {
        id: "l-null",
        parentId: "sec-1",
        order: 1,
        title: "Null status",
        bunnyVideoId: null,
        bunnyStatus: null,
        bunnyUploadExpiresAt: null,
      },
    ]);

    await getAdminCourseTree("course-1");

    expect(getVideoStatus).not.toHaveBeenCalled();
    expect(prisma.contentNode.update).not.toHaveBeenCalled();
  });
});
