"use client";

// LiveNowList — the "watching now" lane (decision 3b: THE ONLY POLLED PANEL).
// Initialised from the server-rendered snapshot (`initial`), then re-fetches
// refreshLiveNowAction every LIVE_NOW_POLL_MS and replaces the rows + the
// "now" clock used for freshness labels. A rejecting tick is swallowed — the
// panel keeps showing the last good data rather than flashing empty/error.
//
// The poll interval's effect deps are intentionally empty: refetching takes
// no arguments and every tick's setState is functional-free (replace, not
// merge), so there is nothing that needs to re-subscribe the interval on
// re-render. Mirrors the stable-interval pattern in
// features/admin/ui/course-tree-editor.tsx (~line 392).

import { useEffect, useState } from "react";
import Link from "next/link";
import { MonitorPlay } from "lucide-react";

import { Card, CardHeader, CardTitle, CardAction, CardContent } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { EmptyState } from "@/shared/ui/empty-state";
import { refreshLiveNowAction } from "./live-now-action";
import { formatThaiRelative } from "./relative-time";
import { LIVE_NOW_POLL_MS, LIVE_NOW_ROW_LIMIT } from "./constants";
import { ADMIN_COPY } from "./admin-copy";
import type { LiveNowEntry } from "./types";

export function LiveNowList({
  initial,
  viewAllHref,
}: {
  initial: LiveNowEntry[];
  viewAllHref?: string;
}) {
  const [entries, setEntries] = useState(initial);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const interval = setInterval(() => {
      refreshLiveNowAction()
        .then((next) => {
          setEntries(next);
          setNow(new Date());
        })
        .catch(() => {});
    }, LIVE_NOW_POLL_MS);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = entries.slice(0, LIVE_NOW_ROW_LIMIT);
  const showViewAll = Boolean(viewAllHref) && entries.length > LIVE_NOW_ROW_LIMIT;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <span aria-hidden className="size-2 rounded-full bg-primary" />
          <CardTitle>{ADMIN_COPY.panels.liveNow}</CardTitle>
        </div>
        <CardAction>
          {showViewAll ? (
            <Link href={viewAllHref as string} className="hover:underline">
              {ADMIN_COPY.viewAll}
            </Link>
          ) : (
            <Badge intent="neutral" className="tabular-nums">
              {entries.length}
            </Badge>
          )}
        </CardAction>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <EmptyState
            icon={MonitorPlay}
            title={ADMIN_COPY.empty.liveNow.title}
            description={ADMIN_COPY.empty.liveNow.description}
          />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((row) => (
              <li
                key={row.userId}
                className="flex min-h-11 items-center justify-between gap-3 py-2"
              >
                <span className="truncate text-sm font-medium">{row.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {formatThaiRelative(row.lastSeenAt, now)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
