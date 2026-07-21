import { describe, it, expect, vi, beforeEach } from "vitest";

// Mocking idiom copied from src/features/video-protect/stores.test.ts: stub
// "server-only" (which throws outside an RSC bundle) and the prisma client,
// then attach fresh mock methods to the shared mocked `prisma` object per
// test. Asserts the store's QUERY SHAPE without a database.

vi.mock("server-only", () => ({}));
vi.mock("@/shared/db/client", () => ({ prisma: {} }));

import { accountLeaseStore } from "./stores";
import { prisma } from "@/shared/db/client";

function mockedLease() {
  return (
    prisma as unknown as {
      playbackLease: { findUnique: ReturnType<typeof vi.fn> };
    }
  ).playbackLease;
}

describe("accountLeaseStore.read", () => {
  beforeEach(() => {
    (prisma as unknown as { playbackLease: unknown }).playbackLease = {
      findUnique: vi.fn(async () => null),
    };
  });

  it("reads exactly one user's lease, selecting only lastSeenAt", async () => {
    const { findUnique } = mockedLease();

    await accountLeaseStore.read("user-1");

    // Scoped to the one user and projecting one column: /account must not be
    // able to see another user's lease, and has no use for playbackToken --
    // a live credential that should never be selected into a render path.
    expect(findUnique).toHaveBeenCalledTimes(1);
    expect(findUnique).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      select: { lastSeenAt: true },
    });
  });

  it("returns the lease shape account-core expects when a row exists", async () => {
    const lastSeenAt = new Date("2026-07-16T09:00:00.000Z");
    mockedLease().findUnique.mockResolvedValueOnce({ lastSeenAt });

    await expect(accountLeaseStore.read("user-1")).resolves.toEqual({ lastSeenAt });
  });

  it("returns null when the user has no lease row at all", async () => {
    mockedLease().findUnique.mockResolvedValueOnce(null);

    // null (not undefined, not a fabricated zero-date) is what
    // deriveAccountView reads as status "none".
    await expect(accountLeaseStore.read("user-1")).resolves.toBeNull();
  });
});
