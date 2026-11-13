"use client";

// T10 — force-release admin UI. Lists the active PlaybackLease rows and lets an
// admin release a stuck one so the learner can start a fresh playback session.
// The real authorization is the admin-only gate inside forceReleaseAction (T7);
// this component is just the surface. Local state is seeded from the server-read
// `leases` prop and a row is dropped optimistically once its release succeeds.
//
// Redesign (Thai-first, frozen glossary ADMIN_COPY.pages.leases): the
// hand-rolled bordered <ul> is now the shared Card primitive (no CardHeader —
// the page above already carries the title, so a second heading here would
// duplicate it), and the bare "No active playback leases." paragraph is the
// shared EmptyState with the same MonitorX glyph the dashboard's quick-actions
// strip uses for this action (ACTION_ICONS.forceRelease), for visual
// continuity between the two entry points.
//
// Locked decision — do NOT add a confirm step: force-releasing a lease is
// reversible/low-harm (worst case the learner just logs back in), a different
// risk profile from an irreversible delete. That's also why the button below
// is `variant="outline"`, not `destructive`: a red button would overstate the
// danger of a normal, expected admin action (DESIGN.md Security Tone —
// "expected limits are not errors"). The action itself stays a single click,
// same as before the redesign.
//
// Per-row failure now routes through REASON_COPY (the shared authzReasonCopy
// base + ADMIN_COPY.pages.leases.reasons) instead of rendering the raw reason
// code the server action returns.

import { useState } from "react";
import { MonitorX } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { forceReleaseAction } from "@/features/admin/force-release";
import type { LeaseRow } from "@/features/admin/types";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";
import { authzReasonCopy } from "./authz-reason-copy";

const COPY = ADMIN_COPY.pages.leases;

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  ...COPY.reasons,
};

// Mirrors account-summary.tsx's DATE_LOCALE convention: en-GB, not th-TH —
// th-TH renders the Buddhist era (2569 for 2026 CE), a product decision
// nobody has taken. `new Date(...)` re-wraps defensively in case the value
// crosses the server/client boundary as a string rather than a live Date.
const DATE_LOCALE = "en-GB";

function formatLastSeen(lastSeenAt: Date): string {
  return new Date(lastSeenAt).toLocaleString(DATE_LOCALE);
}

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
      setErrors((prev) => ({
        ...prev,
        [userId]: REASON_COPY[res.reason] ?? "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง",
      }));
    }
  }

  if (rows.length === 0) {
    return (
      <EmptyState icon={MonitorX} title={COPY.empty.title} description={COPY.empty.description} />
    );
  }

  return (
    <Card>
      <CardContent className="p-0">
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li
              key={row.userId}
              className="flex min-h-11 items-center justify-between gap-4 px-4 py-3"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="truncate text-sm font-medium">{row.name}</p>
                <p className="truncate text-xs text-muted-foreground">{row.email}</p>
                <p className="text-xs text-muted-foreground">
                  {COPY.lastSeenPrefix}{" "}
                  <span className="tabular-nums">{formatLastSeen(row.lastSeenAt)}</span>
                </p>
                {errors[row.userId] && (
                  <p role="alert" className="mt-1 text-xs text-destructive">
                    {COPY.releaseErrorPrefix} ({errors[row.userId]})
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={pendingId === row.userId}
                onClick={() => handleRelease(row.userId)}
              >
                {pendingId === row.userId ? COPY.releasing : COPY.releaseButton}
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
