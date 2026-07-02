import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/shared/db/client", () => ({ prisma: {} }));

import { mintThumbToken, leaseStore } from "./stores";
import { signPathToken } from "./signer";
import { THUMB_TOKEN_TTL_SECONDS } from "./constants";
import { prisma } from "@/shared/db/client";

describe("mintThumbToken", () => {
  let savedKey: string | undefined;

  beforeEach(() => {
    savedKey = process.env.BUNNY_TOKEN_AUTH_KEY;
    vi.useFakeTimers();
  });

  afterEach(() => {
    if (savedKey === undefined) {
      delete process.env.BUNNY_TOKEN_AUTH_KEY;
    } else {
      process.env.BUNNY_TOKEN_AUTH_KEY = savedKey;
    }
    vi.useRealTimers();
  });

  it("returns misconfigured when BUNNY_TOKEN_AUTH_KEY is unset", () => {
    delete process.env.BUNNY_TOKEN_AUTH_KEY;
    const result = mintThumbToken("vid123");
    expect(result).toEqual({ ok: false, reason: "misconfigured" });
  });

  it("happy path: ok=true with correct thumbExpires and thumbToken", () => {
    process.env.BUNNY_TOKEN_AUTH_KEY = "test-key";
    vi.setSystemTime(new Date(1700000000 * 1000));

    const result = mintThumbToken("vid123");

    expect(result.ok).toBe(true);
    if (!result.ok) return; // narrow type

    const expectedExpires = 1700000000 + THUMB_TOKEN_TTL_SECONDS; // 1700021600
    expect(result.thumbExpires).toBe(expectedExpires);
    expect(result.thumbToken).toBe(
      signPathToken("test-key", "/vid123/seek/", expectedExpires),
    );
    // Extra anchor: assert against the literal pre-computed value
    expect(result.thumbToken).toBe("HS256-nVs-wz0iENDfrzP8Ol3HUJRIHra34l6STeRnFcJlRkc");
  });

  it("seek-scoped token differs from directory-scoped token", () => {
    process.env.BUNNY_TOKEN_AUTH_KEY = "test-key";
    vi.setSystemTime(new Date(1700000000 * 1000));

    const result = mintThumbToken("vid123");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const directoryToken = signPathToken(
      "test-key",
      "/vid123/",
      1700000000 + THUMB_TOKEN_TTL_SECONDS,
    );
    expect(result.thumbToken).not.toBe(directoryToken);
  });

  it("deterministic: two calls at same frozen time produce identical results", () => {
    process.env.BUNNY_TOKEN_AUTH_KEY = "test-key";
    vi.setSystemTime(new Date(1700000000 * 1000));

    const r1 = mintThumbToken("vid123");
    const r2 = mintThumbToken("vid123");

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;

    expect(r1.thumbToken).toBe(r2.thumbToken);
    expect(r1.thumbExpires).toBe(r2.thumbExpires);
  });
});

// Auth rework — leaseStore. Asserts the prisma-backed LeaseStore adapter
// issues the EXACT single-statement shapes lease-core.ts's header contract
// requires: claim = one upsert, renew = one updateMany. Never findUnique-then-
// write (that would race two concurrent claims/renews).
describe("leaseStore", () => {
  beforeEach(() => {
    // Attach fresh mock methods to the shared mocked `prisma` object each test.
    (prisma as unknown as { playbackLease: unknown }).playbackLease = {
      upsert: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    };
  });

  it("claim: issues a single upsert with the exact where/create/update shape", async () => {
    const now = new Date("2026-07-01T10:00:00.000Z");

    await leaseStore.claim("user-1", "token-a", now);

    const { upsert } = (
      prisma as unknown as {
        playbackLease: { upsert: ReturnType<typeof vi.fn> };
      }
    ).playbackLease;
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      create: { userId: "user-1", playbackToken: "token-a", lastSeenAt: now },
      update: { playbackToken: "token-a", lastSeenAt: now },
    });
  });

  it("renew: issues a single updateMany scoped to { userId, playbackToken } and returns the count", async () => {
    const now = new Date("2026-07-01T10:00:00.000Z");
    const { playbackLease } = prisma as unknown as {
      playbackLease: { updateMany: ReturnType<typeof vi.fn> };
    };
    playbackLease.updateMany.mockResolvedValueOnce({ count: 0 });

    const count = await leaseStore.renew("user-1", "token-stale", now);

    expect(playbackLease.updateMany).toHaveBeenCalledTimes(1);
    expect(playbackLease.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", playbackToken: "token-stale" },
      data: { lastSeenAt: now },
    });
    expect(count).toBe(0);
  });
});

// Branch B (T2) — leaseStore.release, the force-release admin action's store
// dependency. Asserts a single deleteMany scoped by userId (idempotent: 0 or
// more rows deleted, caller doesn't care which).
describe("leaseStore.release", () => {
  beforeEach(() => {
    (prisma as unknown as { playbackLease: unknown }).playbackLease = {
      deleteMany: vi.fn(async () => ({ count: 1 })),
    };
  });

  it("release: issues a single deleteMany scoped by userId", async () => {
    const { playbackLease } = prisma as unknown as {
      playbackLease: { deleteMany: ReturnType<typeof vi.fn> };
    };

    await leaseStore.release("user-1");

    expect(playbackLease.deleteMany).toHaveBeenCalledTimes(1);
    expect(playbackLease.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
  });
});
