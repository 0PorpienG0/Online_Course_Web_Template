// Wiring loaders for the admin dashboard: resolve the viewer's role, derive
// the DashboardScope, run the DashboardStore queries, and assemble the result
// through the pure dashboard-core functions. Mirrors the thin-glue-layer
// convention (e.g. course-roster.ts wiring course-roster-core.ts) — all
// testable branching logic lives in dashboard-core.ts; this file only wires.

import "server-only";

import { getViewerRole } from "../viewer-role.server";
import { ACTIVITY_ROW_LIMIT, LIVE_NOW_WINDOW_MS } from "./constants";
import { buildActivityFeed, classifyAttention, resolveDashboardScope } from "./dashboard-core";
import { dashboardStore, type DashboardStore } from "./dashboard-store";
import type { DashboardSnapshot, LiveNowEntry } from "./types";

export interface DashboardDataDeps {
  store?: DashboardStore;
  now?: Date;
}

/** Full server-rendered dashboard snapshot (everything except the polled
 * live-now lane, which the client island re-fetches via refreshLiveNowAction). */
export async function getDashboardSnapshot(
  viewerId: string,
  deps?: DashboardDataDeps,
): Promise<DashboardSnapshot> {
  const store = deps?.store ?? dashboardStore;
  const now = deps?.now ?? new Date();

  const role = await getViewerRole(viewerId);
  const scope = resolveDashboardScope(role, viewerId);
  const since = new Date(now.getTime() - LIVE_NOW_WINDOW_MS);

  const [
    students,
    courses,
    activeEnrollments,
    liveNow,
    erroredVideos,
    cappedEnrollments,
    expiringEnrollments,
    neverLoggedIn,
    draftCourses,
    recentEnrollments,
    recentCompletions,
  ] = await Promise.all([
    store.countStudents(scope),
    store.countCourses(scope),
    store.countActiveEnrollments(scope, now),
    store.listLiveNow(scope, since),
    store.listErroredVideos(scope, now),
    store.listCappedEnrollments(scope),
    store.listExpiringEnrollments(scope, now),
    store.listNeverLoggedIn(scope),
    store.listDraftCourses(scope),
    store.listRecentEnrollments(scope, ACTIVITY_ROW_LIMIT),
    store.listRecentCompletions(scope, ACTIVITY_ROW_LIMIT),
  ]);

  const { items: attention, total: attentionTotal } = classifyAttention(
    { erroredVideos, cappedEnrollments, expiringEnrollments, neverLoggedIn, draftCourses },
    now,
  );

  const activity = buildActivityFeed(recentEnrollments, recentCompletions, ACTIVITY_ROW_LIMIT);

  return {
    scope,
    counts: { students, courses, activeEnrollments },
    attention,
    attentionTotal,
    activity,
    liveNow,
  };
}

/** The polled subset of the snapshot — just the live-now lane. */
export async function getLiveNow(viewerId: string, deps?: DashboardDataDeps): Promise<LiveNowEntry[]> {
  const store = deps?.store ?? dashboardStore;
  const now = deps?.now ?? new Date();

  const role = await getViewerRole(viewerId);
  const scope = resolveDashboardScope(role, viewerId);
  const since = new Date(now.getTime() - LIVE_NOW_WINDOW_MS);

  return store.listLiveNow(scope, since);
}
