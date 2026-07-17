"use server";

// Client live-now island poll target (LIVE_NOW_POLL_MS cadence). Thin glue:
// re-resolves the session (requireSession redirects an unauthenticated
// caller straight to /login, same as any other gated entry point) and
// re-checks the role is staff — defense-in-depth so a student polling this
// endpoint directly gets an empty list rather than another student's data.

import { requireSession } from "@/features/auth/session-guard.server";
import { getViewerRole } from "../viewer-role.server";
import { getLiveNow } from "./dashboard-data";
import type { LiveNowEntry } from "./types";

export async function refreshLiveNowAction(): Promise<LiveNowEntry[]> {
  const { user } = await requireSession();

  const role = await getViewerRole(user.id);
  if (role !== "admin" && role !== "teacher") {
    return [];
  }

  return getLiveNow(user.id);
}
