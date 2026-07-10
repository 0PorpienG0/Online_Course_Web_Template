"use server";

// T4 — switchLessonAction server action.
//
// Thin glue layer, mirroring save-position.ts: wires sessionGuard +
// loadWatchPayload (T3's shared security gate) + mapWatchPayloadToSwitchResult
// (the testable pure decision) together. No business logic lives here.
//
// Called by the client in parallel with an optimistic in-place lesson swap:
// the UI updates immediately, this action re-runs the SAME gate the watch
// page's server render uses, and the client reconciles against the result —
// rolling back on no_access/not_found/error, or showing the coming-soon card
// in place on coming_soon.
//
// Security invariant: this re-runs the full loadWatchPayload gate (lesson
// lookup -> enrollment -> coming-soon -> outline) server-side for the
// CURRENT session user, exactly like initial page load. The client never
// supplies anything but the target lessonId.
//
// Never throws to the client: the whole body is wrapped in try/catch. A
// thrown or failing loadWatchPayload call returns { ok: false, reason:
// "error" } instead of crashing the request — this is the failure branch
// the original design lacked, which would otherwise leave the optimistic UI
// permanently stale with no rollback signal.

import { sessionGuard } from "@/features/auth/session-guard.server";
import { loadWatchPayload } from "@/features/player/load-watch-payload";
import {
  mapWatchPayloadToSwitchResult,
  type SwitchLessonResult,
} from "./switch-lesson-core";

export async function switchLessonAction(
  lessonId: string,
): Promise<SwitchLessonResult> {
  try {
    const guard = await sessionGuard();
    if (!guard.ok) {
      return { ok: false, reason: "no_access" };
    }

    const payload = await loadWatchPayload(guard.user.id, lessonId);
    return mapWatchPayloadToSwitchResult(payload);
  } catch {
    return { ok: false, reason: "error" };
  }
}
