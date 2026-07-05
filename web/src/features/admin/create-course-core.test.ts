import { describe, it, expect } from "vitest";
import { createCourse } from "./create-course-core";
import type { CreateCourseStores } from "./create-course-core";
import type { Role } from "./types";

// T2: pure admin-direct course creation. Mirrors register-core.test.ts's
// in-memory-fake pattern. Order under test: validate -> resolve role fresh
// -> authorize createCourse BEFORE any write -> D2 teacherId resolution ->
// insert with slugified title + bounded P2002 retry (nextSlug bump), no
// pre-check (race-free).

function p2002(): Error {
  return Object.assign(new Error("Unique constraint failed on the fields: (`slug`)"), {
    code: "P2002",
  });
}

function makeStores(opts: {
  role?: Role | null;
  /** Number of leading createCourse calls that should throw a P2002 before succeeding. */
  collideCount?: number;
  /** If true, every call throws P2002 (retry-exhaustion path). */
  alwaysCollide?: boolean;
  /** Non-unique-violation error to throw on the first call instead. */
  otherError?: Error;
}): {
  stores: CreateCourseStores;
  roleCalls: { count: number };
  createCalls: Array<{ title: string; description?: string | null; slug: string; teacherId: string; accessType: string; durationDays?: number | null; watchTimeCapHours?: number | null }>;
} {
  const roleCalls = { count: 0 };
  const createCalls: Array<{
    title: string;
    description?: string | null;
    slug: string;
    teacherId: string;
    accessType: string;
    durationDays?: number | null;
    watchTimeCapHours?: number | null;
  }> = [];

  let callIndex = 0;

  const stores: CreateCourseStores = {
    roleStore: {
      async getUserRole() {
        roleCalls.count++;
        return opts.role ?? null;
      },
    },
    courseWriteStore: {
      async createCourse(data) {
        createCalls.push(data);
        const idx = callIndex++;
        if (opts.otherError && idx === 0) {
          throw opts.otherError;
        }
        if (opts.alwaysCollide) {
          throw p2002();
        }
        if (opts.collideCount !== undefined && idx < opts.collideCount) {
          throw p2002();
        }
        return { id: `course-${idx + 1}`, slug: data.slug };
      },
      // Unused by createCourse — present only to satisfy the CourseWriteStore
      // interface shape (T3 added findById/updateMeta/deleteCourse/
      // countEnrollments, none of which create-course-core touches).
      async findById() {
        throw new Error("not used by createCourse");
      },
      async updateMeta() {
        throw new Error("not used by createCourse");
      },
      async deleteCourse() {
        throw new Error("not used by createCourse");
      },
      async countEnrollments() {
        throw new Error("not used by createCourse");
      },
    },
  };

  return { stores, roleCalls, createCalls };
}

const baseInput = {
  actorUserId: "actor-1",
  title: "Intro to React",
  teacherId: "teacher-1",
  accessType: "lifetime" as const,
};

describe("createCourse", () => {
  it("admin actor with explicit teacherId -> ok:true, createCourse called once with that teacherId and slugified title", async () => {
    const { stores, createCalls } = makeStores({ role: "admin" });
    const result = await createCourse(stores, baseInput);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok");
    expect(result.slug).toBe("intro-to-react");
    expect(createCalls).toHaveLength(1);
    expect(createCalls[0]).toMatchObject({
      title: "Intro to React",
      slug: "intro-to-react",
      teacherId: "teacher-1",
      accessType: "lifetime",
    });
  });

  it("teacher actor -> teacherId is forced to actorUserId, ignoring any client-supplied teacherId", async () => {
    const { stores, createCalls } = makeStores({ role: "teacher" });
    const result = await createCourse(stores, {
      ...baseInput,
      actorUserId: "teacher-self",
      teacherId: "someone-else",
    });

    expect(result.ok).toBe(true);
    expect(createCalls).toHaveLength(1);
    expect(createCalls[0].teacherId).toBe("teacher-self");
  });

  it("duration accessType with durationDays -> passes durationDays through", async () => {
    const { stores, createCalls } = makeStores({ role: "admin" });
    const result = await createCourse(stores, {
      ...baseInput,
      accessType: "duration",
      durationDays: 30,
    });

    expect(result.ok).toBe(true);
    expect(createCalls[0].accessType).toBe("duration");
    expect(createCalls[0].durationDays).toBe(30);
  });

  it("student actor -> refused not_staff, zero createCourse calls", async () => {
    const { stores, createCalls } = makeStores({ role: "student" });
    const result = await createCourse(stores, baseInput);
    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(createCalls).toHaveLength(0);
  });

  it("null role (deleted user) -> refused not_staff, zero createCourse calls", async () => {
    const { stores, createCalls } = makeStores({ role: null });
    const result = await createCourse(stores, baseInput);
    expect(result).toEqual({ ok: false, reason: "not_staff" });
    expect(createCalls).toHaveLength(0);
  });

  it("empty title -> invalid_input, zero store calls (not even getUserRole)", async () => {
    const { stores, roleCalls, createCalls } = makeStores({ role: "admin" });
    const result = await createCourse(stores, { ...baseInput, title: "   " });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createCalls).toHaveLength(0);
  });

  it("invalid accessType -> invalid_input, zero store calls", async () => {
    const { stores, roleCalls, createCalls } = makeStores({ role: "admin" });
    const result = await createCourse(stores, {
      ...baseInput,
      // @ts-expect-error deliberately invalid for the test
      accessType: "forever",
    });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createCalls).toHaveLength(0);
  });

  it("accessType duration without durationDays -> invalid_input, zero store calls", async () => {
    const { stores, roleCalls, createCalls } = makeStores({ role: "admin" });
    const result = await createCourse(stores, { ...baseInput, accessType: "duration" });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createCalls).toHaveLength(0);
  });

  it("accessType duration with non-positive durationDays -> invalid_input, zero store calls", async () => {
    const { stores, roleCalls, createCalls } = makeStores({ role: "admin" });
    const result = await createCourse(stores, { ...baseInput, accessType: "duration", durationDays: 0 });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createCalls).toHaveLength(0);
  });

  it("admin without teacherId -> invalid_input, zero store calls", async () => {
    const { stores, roleCalls, createCalls } = makeStores({ role: "admin" });
    const result = await createCourse(stores, { ...baseInput, teacherId: "" });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(roleCalls.count).toBe(0);
    expect(createCalls).toHaveLength(0);
  });

  it("slug collision on first attempt -> retries and succeeds with -2 suffix", async () => {
    const { stores, createCalls } = makeStores({ role: "admin", collideCount: 1 });
    const result = await createCourse(stores, baseInput);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok");
    expect(result.slug).toBe("intro-to-react-2");
    expect(createCalls).toHaveLength(2);
    expect(createCalls[0].slug).toBe("intro-to-react");
    expect(createCalls[1].slug).toBe("intro-to-react-2");
  });

  it("retry exhaustion (always colliding) -> refused slug_unavailable", async () => {
    const { stores, createCalls } = makeStores({ role: "admin", alwaysCollide: true });
    const result = await createCourse(stores, baseInput);

    expect(result).toEqual({ ok: false, reason: "slug_unavailable" });
    // Bounded retry: some finite number of attempts, not infinite.
    expect(createCalls.length).toBeGreaterThan(1);
    expect(createCalls.length).toBeLessThanOrEqual(10);
  });

  it("non-unique-violation error from the store rethrows rather than retrying", async () => {
    const boom = new Error("connection reset");
    const { stores, createCalls } = makeStores({ role: "admin", otherError: boom });

    await expect(createCourse(stores, baseInput)).rejects.toBe(boom);
    expect(createCalls).toHaveLength(1);
  });
});
