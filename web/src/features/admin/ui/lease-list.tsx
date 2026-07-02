"use client";

// T10 — force-release admin UI. Lists the active PlaybackLease rows and lets an
// admin release a stuck one so the learner can start a fresh playback session.
// The real authorization is the admin-only gate inside forceReleaseAction (T7);
// this component is just the surface. Local state is seeded from the server-read
// `leases` prop and a row is dropped optimistically once its release succeeds.

import { useState } from "react";

import { Button } from "@/shared/ui/button";
import { forceReleaseAction } from "@/features/admin/force-release";
import type { LeaseRow } from "@/features/admin/types";

export function LeaseList({ leases }: { leases: LeaseRow[] }) {
  const [rows, setRows] = useState<LeaseRow[]>(leases);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function handleRelease(userId: string) {
    setErrors((prev) => {
      const next = { ...prev };
      delete next[userId];
      return next;
    });
    setPendingId(userId);
    const res = await forceReleaseAction({ targetUserId: userId });
    setPendingId(null);
    if (res.ok) {
      setRows((prev) => prev.filter((r) => r.userId !== userId));
    } else {
      setErrors((prev) => ({ ...prev, [userId]: res.reason }));
    }
  }

  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No active playback leases.</p>
    );
  }

  return (
    <ul className="divide-y divide-border rounded-xl border border-border">
      {rows.map((row) => (
        <li
          key={row.userId}
          className="flex items-center justify-between gap-4 px-4 py-3"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{row.name}</p>
            <p className="truncate text-xs text-muted-foreground">{row.email}</p>
            <p className="text-xs text-muted-foreground">
              Last seen {new Date(row.lastSeenAt).toLocaleString()}
            </p>
            {errors[row.userId] && (
              <p role="alert" className="mt-1 text-xs text-destructive">
                Couldn&apos;t release ({errors[row.userId]}).
              </p>
            )}
          </div>
          <Button
            variant="destructive"
            size="sm"
            disabled={pendingId === row.userId}
            onClick={() => handleRelease(row.userId)}
          >
            {pendingId === row.userId ? "Releasing…" : "Release"}
          </Button>
        </li>
      ))}
    </ul>
  );
}
