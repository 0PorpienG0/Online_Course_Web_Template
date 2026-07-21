import { UserPlus, CheckCircle2, History, type LucideIcon } from "lucide-react";

import { Card, CardHeader, CardTitle, CardContent } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { ADMIN_COPY } from "./admin-copy";
import { formatThaiRelative } from "./relative-time";
import type { ActivityEntry, ActivityKind } from "./types";

// ActivityFeed — the recent-activity lane (decisions 2d, F1a/F2a). A quiet
// "what happened" panel, server-rendered from a snapshot — no polling, no
// client hooks. Tertiary in tone: hairline monochrome icons that never carry
// tone, muted relative timestamps. Rows are NOT links (feed events have no
// per-event page). Anatomy (icon + actor/verb/object + time) is locked so an
// ActivityEvent DB source can replace the synthesis later without touching
// this component.

const KIND_ICON: Record<ActivityKind, LucideIcon> = {
  enrolled: UserPlus,
  completed_lesson: CheckCircle2,
};

const KIND_VERB: Record<ActivityKind, string> = {
  enrolled: ADMIN_COPY.activity.enrolled,
  completed_lesson: ADMIN_COPY.activity.completedLesson,
};

function ActivityRow({ entry, now }: { entry: ActivityEntry; now: Date }) {
  const Icon = KIND_ICON[entry.kind];

  return (
    <div className="flex min-h-11 items-center gap-3 py-2">
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 text-sm leading-normal text-balance">
        <span className="font-medium">{entry.actorName}</span>{" "}
        <span>{KIND_VERB[entry.kind]}</span>{" "}
        <span>{entry.objectTitle}</span>
      </p>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {formatThaiRelative(entry.at, now)}
      </span>
    </div>
  );
}

export function ActivityFeed({ entries, now }: { entries: ActivityEntry[]; now: Date }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{ADMIN_COPY.panels.activity}</CardTitle>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <EmptyState
            icon={History}
            title={ADMIN_COPY.empty.activity.title}
            description={ADMIN_COPY.empty.activity.description}
          />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {entries.map((entry) => (
              <li key={entry.id}>
                <ActivityRow entry={entry} now={now} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
