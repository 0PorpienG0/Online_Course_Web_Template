import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  Gauge,
  UserX,
  PencilLine,
  CheckCircle2,
  type LucideIcon,
} from "lucide-react";

import { Card, CardHeader, CardTitle, CardAction, CardContent } from "@/shared/ui/card";
import { Badge, type BadgeIntent } from "@/shared/ui/badge";
import { EmptyState } from "@/shared/ui/empty-state";
import { ADMIN_COPY } from "./admin-copy";
import type { AttentionItem, AttentionKind } from "./types";

// AttentionPanel — the needs-attention lane (decisions 2d, 7c). Five kinds,
// each a row where the subject's identity (student/course/lesson name) is
// the point. Icons are hairline monochrome and never carry tone (DESIGN.md);
// tone lives in the Badge intent + its Thai kind label. `items` is
// already truncated (max PANEL_ROW_LIMIT) + ordered by the data layer;
// `total` drives the overflow count note — there is no aggregate attention
// route, so overflow is an honest count, never a link.

const KIND_CONFIG: Record<AttentionKind, { icon: LucideIcon; intent: BadgeIntent }> = {
  video_errored: { icon: AlertTriangle, intent: "error" },
  near_expiry: { icon: CalendarClock, intent: "warning" },
  near_cap: { icon: Gauge, intent: "warning" },
  never_logged_in: { icon: UserX, intent: "neutral" },
  draft_course: { icon: PencilLine, intent: "neutral" },
};

function AttentionRow({ item }: { item: AttentionItem }) {
  const { icon: Icon, intent } = KIND_CONFIG[item.kind];

  const body = (
    <div className="flex min-h-11 items-center gap-3 py-2">
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <span className="truncate text-sm font-medium">{item.title}</span>
        {item.context && (
          <span className="truncate text-xs text-muted-foreground">{item.context}</span>
        )}
      </div>
      <Badge intent={intent} className="shrink-0">
        {ADMIN_COPY.attention[item.kind]}
      </Badge>
    </div>
  );

  if (item.href) {
    return (
      <Link
        href={item.href}
        className="-mx-2 block rounded-md px-2 transition-colors hover:bg-muted"
      >
        {body}
      </Link>
    );
  }

  return <div className="-mx-2 px-2">{body}</div>;
}

export function AttentionPanel({ items, total }: { items: AttentionItem[]; total: number }) {
  const overflow = total - items.length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ADMIN_COPY.panels.attention}</CardTitle>
        <CardAction>
          <Badge intent="neutral" className="tabular-nums">
            {total}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={ADMIN_COPY.empty.attention.title}
            description={ADMIN_COPY.empty.attention.description}
          />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {items.map((item) => (
              <li key={item.id}>
                <AttentionRow item={item} />
              </li>
            ))}
            {overflow > 0 && (
              <li className="flex min-h-11 items-center py-2 text-sm text-muted-foreground">
                และอีก <span className="tabular-nums px-1">{overflow}</span> รายการ
              </li>
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
