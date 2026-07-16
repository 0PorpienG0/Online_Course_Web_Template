// Prisma-backed read for /account's lease field.
//
// `leaseStore` (src/features/video-protect/stores.ts) owns the PlaybackLease
// WRITES — claim / renew / release — and deliberately has no read: nothing in
// the playback path ever needs to look a lease up without also writing it.
// `leaseListStore` (src/features/admin/stores.ts) reads ALL leases for the
// admin force-release table. /account needs neither: it needs exactly one
// user's lease, read-only.
//
// Kept a dedicated one-purpose const rather than folded into `leaseStore`,
// mirroring `lessonLookupStore`'s reasoning: it is a distinct read shape
// (AccountLease) and a distinct seam, consumed only by /account. Widening the
// playback lease store with a read no playback code path uses would invite
// exactly the findUnique-then-write race its header warns about.
//
// Single prisma statement, like every other store here.

import "server-only";

import { prisma } from "@/shared/db/client";
import type { AccountLease } from "./account-core";

export const accountLeaseStore = {
  /** The viewer's own lease, or `null` when no row exists (never played, or force-released). */
  async read(userId: string): Promise<AccountLease> {
    const row = await prisma.playbackLease.findUnique({
      where: { userId },
      select: { lastSeenAt: true },
    });
    return row === null ? null : { lastSeenAt: row.lastSeenAt };
  },
};
