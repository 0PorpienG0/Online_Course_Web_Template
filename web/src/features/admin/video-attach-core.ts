// T5-core (PR-3A): pure admin lesson-video attach + status-resolve. Mirrors
// content-node-core.ts's gate order:
//   1. Validate input — zero store calls on failure (not even getUserRole).
//   2. Resolve the actor's authoritative role fresh (Arch-1: from Prisma via
//      RoleStore, never a client-supplied/session role).
//   3. Fetch the target lesson node (findNode / getVideoRef) — doubles as
//      both the existence check (not_found) AND the source of the courseId
//      used for the ownership probe.
//   4. authorizeAdminAction({action:"manageCourse", role, ownsCourse}) —
//      refuse BEFORE any Bunny gateway call AND before any write. A
//      non-owner/non-staff caller must trigger ZERO bunny.createVideo /
//      bunny.getVideoStatus calls and ZERO store writes — this is the
//      security-critical property of this module (a leaked Bunny video
//      create/status probe would let an unauthorized caller burn API quota
//      or fish for a lesson's transcode state).
//   5. Call the Bunny gateway, then persist the result.
//
// The Bunny gateway itself is injected (BunnyVideoGateway below) rather than
// imported from bunny-stream.ts directly: this core module stays a pure
// "-core" (no Prisma import, no "server-only", no env, no Date.now()) and is
// unit-tested with in-memory fakes. bunny-stream.ts's real createVideo/
// getVideoStatus structurally satisfy this interface and are wired in by the
// T7 "use server" wrapper.

import { authorizeAdminAction, type AdminAuthzReason } from "./capabilities";
import type { ContentNodeStore, CourseOwnershipStore, LessonVideoStore, LessonVideoStatus, RoleStore } from "./types";

/**
 * Liveness-deadline grace window (interrupted-upload recovery). `mint`
 * seeds `bunnyUploadExpiresAt` at `now + GRACE_MS`; while a tus upload is
 * actively running, the client's heartbeat (`extendUploadDeadline`) bumps
 * that deadline forward by another `GRACE_MS` every beat. A client that goes
 * dead stops bumping, so the deadline lapses ~`GRACE_MS` after the last
 * beat, at which point `applyExpiryFloor` is free to flip a still-"uploading"
 * row to "errored" on the next live Bunny read.
 */
export const GRACE_MS = 90_000;

/**
 * Floors a freshly-polled Bunny status against the upload's liveness
 * deadline. Rationale: right after a TUS transfer completes, Bunny can sit
 * at code 0/1 — which `mapBunnyStatus` reports as "uploading" — for a few
 * seconds while it starts ingesting. That means "uploading" is ambiguous: it
 * could be a live, still-in-flight upload, OR a transfer that died mid-way
 * and will never progress. The liveness deadline (`bunnyUploadExpiresAt`,
 * seeded at mint as `now + GRACE_MS` and pushed forward by the heartbeat
 * while the upload runs) is the ONLY provably-terminal signal we have that
 * an upload is dead: `now > expiresAt` means no heartbeat has landed in over
 * `GRACE_MS`, so a status still stuck on "uploading" past that point is
 * conclusively an interrupted upload, not a slow one. A row that actually
 * reached "finished" is reported as "finished" directly by Bunny and is kept
 * as finished even past its deadline — the floor only ever demotes
 * "uploading", never "finished" or "processing". `storedStatus === "errored"`
 * is sticky: once a row has been marked errored, it never gets resurrected
 * back to "uploading" by a stale/racing Bunny poll.
 */
export function applyExpiryFloor(args: {
  bunnyStatus: LessonVideoStatus;
  storedStatus: string | null;
  expiresAt: Date | null;
  now: Date;
}): LessonVideoStatus {
  const { bunnyStatus, storedStatus, expiresAt, now } = args;
  if (bunnyStatus === "uploading") {
    if (storedStatus === "errored") return "errored"; // sticky: never resurrect a failed row
    if (expiresAt !== null && now > expiresAt) return "errored"; // provably interrupted: past the liveness deadline
  }
  return bunnyStatus; // processing/finished/errored pass straight through
}

export interface BunnyVideoGateway {
  createVideo(
    title: string,
  ): Promise<
    { ok: true; guid: string } | { ok: false; reason: "misconfigured" | "bunny_error"; status?: number }
  >;
  getVideoStatus(
    guid: string,
  ): Promise<
    | { ok: true; status: LessonVideoStatus; durationSeconds: number | null }
    | { ok: false; reason: "misconfigured" | "bunny_error"; status?: number }
  >;
}

export interface VideoAttachStores {
  roleStore: RoleStore;
  courseStore: CourseOwnershipStore;
  nodeStore: Pick<ContentNodeStore, "findNode"> & LessonVideoStore;
  bunny: BunnyVideoGateway;
}

/**
 * "unauthorized" is only ever produced by the "use server" wrapper's
 * session-guard failure case — these core functions never return it (same
 * convention as ContentNodeReason / CreateCourseReason).
 */
export type VideoAttachReason =
  | AdminAuthzReason
  | "unauthorized"
  | "invalid_input"
  | "not_found"
  | "bunny_error";

export interface AttachVideoInput {
  actorUserId: string;
  lessonId: string;
  title: string;
}

export type AttachVideoResult = { ok: false; reason: VideoAttachReason } | { ok: true; guid: string };

export async function attachVideo(
  stores: VideoAttachStores,
  input: AttachVideoInput,
): Promise<AttachVideoResult> {
  const lessonId = input.lessonId.trim();
  const title = input.title.trim();

  // 1. Validate — zero store calls on failure.
  if (lessonId.length === 0 || title.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the node — resolves ownsCourse AND doubles as the existence +
  //    type check (video only attaches to a lesson, never a container).
  const node = await stores.nodeStore.findNode(lessonId);
  if (node === null || node.type !== "lesson") {
    return { ok: false, reason: "not_found" };
  }
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(node.courseId, input.actorUserId);

  // 4. Authorize BEFORE any Bunny call or write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Create the Bunny video placeholder, then persist guid + initial status.
  const created = await stores.bunny.createVideo(title);
  if (!created.ok) {
    return { ok: false, reason: "bunny_error" };
  }

  await stores.nodeStore.setBunnyGuid(lessonId, created.guid);
  await stores.nodeStore.setBunnyStatus(lessonId, "uploading");

  return { ok: true, guid: created.guid };
}

export interface ResolveStatusInput {
  actorUserId: string;
  lessonId: string;
  now: Date;
}

export type ResolveStatusResult =
  | { ok: false; reason: VideoAttachReason }
  | { ok: true; status: LessonVideoStatus; durationSeconds: number | null };

export async function resolveStatus(
  stores: VideoAttachStores,
  input: ResolveStatusInput,
): Promise<ResolveStatusResult> {
  const lessonId = input.lessonId.trim();

  // 1. Validate — zero store calls on failure.
  if (lessonId.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the video ref — resolves ownsCourse AND doubles as the
  //    existence + type check.
  const ref = await stores.nodeStore.getVideoRef(lessonId);
  if (ref === null || ref.type !== "lesson") {
    return { ok: false, reason: "not_found" };
  }
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(ref.courseId, input.actorUserId);

  // 4. Authorize BEFORE any Bunny call or write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Nothing uploaded yet — no Bunny video to check.
  if (ref.bunnyVideoId === null) {
    return { ok: false, reason: "not_found" };
  }

  // 6. Poll Bunny, then persist the result.
  const status = await stores.bunny.getVideoStatus(ref.bunnyVideoId);
  if (!status.ok) {
    return { ok: false, reason: "bunny_error" };
  }

  const resolved = applyExpiryFloor({
    bunnyStatus: status.status,
    storedStatus: ref.bunnyStatus,
    expiresAt: ref.bunnyUploadExpiresAt ?? null,
    now: input.now,
  });

  await stores.nodeStore.setBunnyStatus(lessonId, resolved);
  if (status.status === "finished" && status.durationSeconds !== null) {
    await stores.nodeStore.backfillDuration(lessonId, status.durationSeconds);
  }

  return { ok: true, status: resolved, durationSeconds: status.durationSeconds };
}

export interface MarkUploadInterruptedInput {
  actorUserId: string;
  lessonId: string;
  now: Date;
}

export type MarkUploadInterruptedResult = { ok: false; reason: VideoAttachReason } | { ok: true };

/**
 * Lets the client persist its ephemeral tus-onError knowledge that an upload
 * died mid-transfer, WITHOUT ever writing "errored" directly: it only
 * TIGHTENS the liveness deadline (`bunnyUploadExpiresAt`) to `now`.
 * The next live Bunny poll (resolveStatus -> applyExpiryFloor) is still the
 * sole place that flips a row to "errored", and it only does so if Bunny
 * STILL reports "uploading" past the (now-tightened) deadline. If the bytes
 * actually reached Bunny despite the client-observed error, a subsequent
 * poll reporting "processing"/"finished" passes straight through untouched
 * — tightening the deadline can never manufacture a false failure on a
 * completed upload. Auth gate mirrors attachVideo/resolveStatus exactly:
 * validate input, resolve the actor's authoritative role, fetch the lesson
 * node (existence + type check), authorize BEFORE any write. A refused
 * caller (not_owner/not_staff/not_found/invalid_input) must trigger ZERO
 * setUploadDeadline calls — the security-critical property of this module.
 * `stores.bunny` is unused here (reused from VideoAttachStores, not called).
 */
export async function markUploadInterrupted(
  stores: VideoAttachStores,
  input: MarkUploadInterruptedInput,
): Promise<MarkUploadInterruptedResult> {
  const lessonId = input.lessonId.trim();

  // 1. Validate — zero store calls on failure.
  if (lessonId.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the node — resolves ownsCourse AND doubles as the existence +
  //    type check.
  const node = await stores.nodeStore.findNode(lessonId);
  if (node === null || node.type !== "lesson") {
    return { ok: false, reason: "not_found" };
  }
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(node.courseId, input.actorUserId);

  // 4. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Tighten the deadline to now — nothing else.
  await stores.nodeStore.setUploadDeadline(lessonId, input.now);

  return { ok: true };
}

export interface ExtendUploadDeadlineInput {
  actorUserId: string;
  lessonId: string;
  now: Date;
}

export type ExtendUploadDeadlineResult = { ok: false; reason: VideoAttachReason } | { ok: true };

/**
 * The heartbeat/liveness extend: while a tus upload is actively running, the
 * client calls this every `GRACE_MS`-fraction interval (currently every 30s,
 * a third of `GRACE_MS`) to push the liveness deadline (`bunnyUploadExpiresAt`)
 * forward to `now + GRACE_MS`. The server — not the client — adds the grace
 * window; the client never sends a deadline, only "I'm still alive, at
 * `now`". A dead client simply stops calling this, so the deadline it last
 * set eventually lapses and `applyExpiryFloor` (unchanged) is free to flip a
 * still-"uploading" row to "errored" on the next live Bunny poll. This is a
 * structural sibling of `markUploadInterrupted` — same input/result shape,
 * same gate order (validate input -> resolve authoritative role -> fetch the
 * lesson node for existence/type + ownership -> authorize BEFORE any write)
 * — the only difference is what's written: `markUploadInterrupted` tightens
 * the deadline to `now` (fail fast), this extends it to `now + GRACE_MS`
 * (stay alive). Auth gate mirrors attachVideo/resolveStatus/
 * markUploadInterrupted exactly: a refused caller (not_owner/not_staff/
 * not_found/invalid_input) must trigger ZERO setUploadDeadline calls — the
 * security-critical property of this module. `stores.bunny` is unused here
 * (reused from VideoAttachStores, not called).
 */
export async function extendUploadDeadline(
  stores: VideoAttachStores,
  input: ExtendUploadDeadlineInput,
): Promise<ExtendUploadDeadlineResult> {
  const lessonId = input.lessonId.trim();

  // 1. Validate — zero store calls on failure.
  if (lessonId.length === 0) {
    return { ok: false, reason: "invalid_input" };
  }

  // 2. Authoritative role.
  const role = await stores.roleStore.getUserRole(input.actorUserId);

  // 3. Fetch the node — resolves ownsCourse AND doubles as the existence +
  //    type check.
  const node = await stores.nodeStore.findNode(lessonId);
  if (node === null || node.type !== "lesson") {
    return { ok: false, reason: "not_found" };
  }
  const ownsCourse = await stores.courseStore.isCourseTaughtBy(node.courseId, input.actorUserId);

  // 4. Authorize BEFORE any write.
  const gate = authorizeAdminAction({ action: "manageCourse", role, ownsCourse });
  if (!gate.ok) {
    return { ok: false, reason: gate.reason };
  }

  // 5. Extend the deadline to now + GRACE_MS — nothing else.
  await stores.nodeStore.setUploadDeadline(lessonId, new Date(input.now.getTime() + GRACE_MS));

  return { ok: true };
}
