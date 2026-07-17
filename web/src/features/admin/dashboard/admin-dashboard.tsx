import { PageTitle } from "@/shared/ui/page-title";
import type { AdminSurface } from "../admin-surfaces";
import { ActivityFeed } from "./activity-feed";
import { ADMIN_COPY } from "./admin-copy";
import { AttentionPanel } from "./attention-panel";
import { LiveNowList } from "./live-now-list";
import { QuickActionsStrip } from "./quick-actions-strip";
import { StatTileRow } from "./stat-tile-row";
import type { DashboardSnapshot } from "./types";

// The /admin dashboard composition (grilled decisions 2026-07-17): a
// role-scoped data dashboard that stays the central hub. Stat tiles lead
// (decision 7c: the number IS the content), the quick-actions strip keeps
// every surface reachable on a zero-data install (4c), and the three panels
// split by tempo — attention (act on it), live-now (happening, the only
// polled lane), activity (happened, quiet snapshot).
//
// Teacher scope (F3): the data arrives pre-scoped; the only composition
// difference is the leases deep-link, which is admin-only — teachers get the
// same panels over their own courses, with designed empty states carrying
// any holes.
export function AdminDashboard({
  snapshot,
  surfaces,
  now,
}: {
  snapshot: DashboardSnapshot;
  surfaces: AdminSurface[];
  now: Date;
}) {
  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>{ADMIN_COPY.dashboardTitle}</PageTitle>
        <QuickActionsStrip surfaces={surfaces} />
      </div>

      <StatTileRow counts={snapshot.counts} />

      <div className="grid gap-6 lg:grid-cols-2">
        <AttentionPanel
          items={snapshot.attention}
          total={snapshot.attentionTotal}
        />
        <LiveNowList
          initial={snapshot.liveNow}
          viewAllHref={snapshot.scope.isAdmin ? "/admin/leases" : undefined}
        />
        <div className="lg:col-span-2">
          <ActivityFeed entries={snapshot.activity} now={now} />
        </div>
      </div>
    </section>
  );
}
