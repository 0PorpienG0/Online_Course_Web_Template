"use client";

// T5-ui — CourseTreeEditor: the admin course-authoring tree (sections +
// lessons). Wires the T5 server actions (createSectionAction/
// createLessonAction/renameNodeAction/deleteNodeAction/reorderNodeAction) —
// the real authorization boundary is content-node-core.ts; this is only the
// surface, mirroring the sibling admin forms' idiom (course-editor-form.tsx,
// enroll-form.tsx): call the action, surface `{ok:false}` reasons via
// authzReasonCopy, and on success call router.refresh() so the server-loaded
// tree (course-tree.ts, read by the page) is re-fetched with the new data —
// same refresh-after-mutation idiom as nav-auth.tsx/sign-out-button.tsx.
//
// Delete uses a light inline confirm (D13: sections/lessons delete freely —
// this is NOT the heavy type-to-confirm reserved for whole-course delete in
// course-delete-section.tsx). T1 — busy-tracking is per-node (`pendingNodes`),
// keyed by node id (plus sentinel keys for the add-section/add-lesson forms,
// which aren't tied to an existing node id) — see the state declarations
// below. This is optimistic-UI groundwork (later slices); behavior here is
// otherwise unchanged from the original single-flag `pending` model.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as tus from "tus-js-client";

import { Button, buttonVariants } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  createSectionAction,
  createLessonAction,
  renameNodeAction,
  deleteNodeAction,
  reorderNodeAction,
  setLessonPublishedAction,
  setCoursePublishedAction,
} from "@/features/admin/content-nodes";
import {
  createVideoAction,
  refreshStatusAction,
  markUploadInterruptedAction,
  heartbeatUploadAction,
} from "@/features/admin/content-video";
import type { AdminCourseTree, AdminLessonRow } from "@/features/admin/content-node-core";
import { formatLessonDuration } from "@/features/player/outline-core";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  not_staff: "You don’t have permission to manage course content.",
  not_owner: "You can only manage courses you teach.",
  invalid_input: "Enter a title before saving.",
  not_found: "That item no longer exists — refresh and try again.",
  invalid_parent: "That section no longer exists — refresh and try again.",
  bunny_error: "Couldn't reach the video service. Try again.",
};

// F1 — role-aware copy for the "video service not configured" upload
// failure. An admin can actually fix this (server settings), so they get an
// actionable nudge; a non-admin teacher can't, so they're pointed at the
// person who can. Pure + exported so it's unit-testable without rendering.
export function misconfiguredUploadCopy(isAdmin: boolean): string {
  return isAdmin
    ? "Video hosting isn't set up yet. Add your video service credentials in the server settings to enable uploads."
    : "Video hosting isn't set up yet. Ask your platform administrator to finish setting it up.";
}

// T8 — per-lesson upload progress. Deliberately SEPARATE from `pendingNodes`
// below: a multi-minute TUS upload for one lesson must never disable the
// rest of the tree (other lessons, other sections, the add-section form).
// Keyed by lesson id; a lesson with no entry has no in-flight upload this
// session.
type LessonUpload =
  | { phase: "creating"; progress: number }
  | { phase: "uploading"; progress: number }
  | { phase: "error"; progress: number; message: string };

function statusBadgeText(status: string | null): string {
  if (status === "finished") return "Video ready";
  if (status === "uploading") return "Uploading…";
  if (status === "processing") return "Processing…";
  if (status === "errored") return "Upload failed";
  return "Video attached";
}

function reasonText(reason: string): string {
  return REASON_COPY[reason] ?? "Something went wrong.";
}

interface EditTarget {
  id: string;
  title: string;
}

// T1 — sentinel pending-map keys for forms not tied to an existing node id.
// Chosen so they cannot collide with real node ids (which come from the DB).
const ADD_SECTION_PENDING_KEY = "__addSection__";

// Layer 3 — client heartbeat cadence for the upload-liveness deadline. The
// server's GRACE_MS is 90s (3 intervals), so a single dropped beat (a slow
// tick, a backgrounded/throttled tab) is tolerated without the deadline
// lapsing.
const HEARTBEAT_INTERVAL_MS = 30_000;

// T3 — temp-id generator for optimistic create. A module-level counter
// (rather than crypto.randomUUID) keeps this deterministic and dependency-
// free across every runtime (browser, jsdom tests, edge). The `__tmp_`
// prefix can't collide with real DB ids or ADD_SECTION_PENDING_KEY.
let tempIdCounter = 0;
function nextTempId(): string {
  tempIdCounter += 1;
  return `__tmp_${tempIdCounter}`;
}

// T2 — D4: pure optimistic-patch helpers. A node id may be either a section
// or a lesson nested inside a section, so both patches search both levels.
// Immutable throughout (map/filter) — never mutate `t` or its nested arrays.
function patchRenameTitle(
  t: AdminCourseTree,
  nodeId: string,
  title: string,
): AdminCourseTree {
  return {
    sections: t.sections.map((section) =>
      section.id === nodeId
        ? { ...section, title }
        : {
            ...section,
            lessons: section.lessons.map((lesson) =>
              lesson.id === nodeId ? { ...lesson, title } : lesson,
            ),
          },
    ),
  };
}

function patchRemoveNode(t: AdminCourseTree, nodeId: string): AdminCourseTree {
  return {
    sections: t.sections
      .filter((section) => section.id !== nodeId)
      .map((section) => ({
        ...section,
        lessons: section.lessons.filter((lesson) => lesson.id !== nodeId),
      })),
  };
}

// T3 — D3: optimistic-create patch helpers. New rows are inserted with a
// temp id up front (see nextTempId above); the caller marks that id pending
// in `pendingNodes` in the same tick, so no action can ever fire against a
// temp id before it's reconciled to (or reverted from) a real one.
function patchAddSection(
  t: AdminCourseTree,
  tempId: string,
  title: string,
): AdminCourseTree {
  const nextOrder =
    t.sections.length > 0 ? Math.max(...t.sections.map((s) => s.order)) + 1 : 1;
  return {
    sections: [...t.sections, { id: tempId, title, order: nextOrder, lessons: [] }],
  };
}

function patchAddLesson(
  t: AdminCourseTree,
  sectionId: string,
  tempId: string,
  title: string,
): AdminCourseTree {
  return {
    sections: t.sections.map((section) => {
      if (section.id !== sectionId) return section;
      const nextOrder =
        section.lessons.length > 0
          ? Math.max(...section.lessons.map((l) => l.order)) + 1
          : 1;
      return {
        ...section,
        lessons: [
          ...section.lessons,
          {
            id: tempId,
            title,
            order: nextOrder,
            bunnyVideoId: null,
            bunnyStatus: null,
            durationSeconds: null,
            // F11 — new lessons are born published (Prisma default true).
            published: true,
          },
        ],
      };
    }),
  };
}

// T3 — D3: swap a temp id for the real server-assigned id once create
// resolves. Searches sections AND lessons, since a temp id may be either.
function patchReconcileId(
  t: AdminCourseTree,
  tempId: string,
  realId: string,
): AdminCourseTree {
  return {
    sections: t.sections.map((section) =>
      section.id === tempId
        ? { ...section, id: realId }
        : {
            ...section,
            lessons: section.lessons.map((lesson) =>
              lesson.id === tempId ? { ...lesson, id: realId } : lesson,
            ),
          },
    ),
  };
}

// T4 — optimistic reorder swap. Moves `nodeId` one slot in `direction`
// within its OWN sibling array (sections at top level, lessons inside their
// section). Position-only: it swaps array slots and does NOT renumber the
// `order` fields — the server owns order via swap-only semantics, and the
// mirror only needs the right visual position. Boundary (already first/last)
// returns `t` unchanged. Immutable throughout.
function swapInArray<T>(arr: T[], i: number, direction: "up" | "down"): T[] | null {
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= arr.length) return null;
  const next = [...arr];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

// T1 (PR-3B) — pure patch for the recurring status poll: updates only the
// matching lesson's `bunnyStatus`, leaving everything else untouched.
// Returns `t` unchanged when the status already matches, so a no-op tick
// (the common case — Bunny hasn't moved on) doesn't even create a new tree
// object (helps, though the effect's re-run is already gated on `pendingKey`
// below, not on tree identity).
function patchLessonStatus(
  t: AdminCourseTree,
  lessonId: string,
  status: string,
): AdminCourseTree {
  let changed = false;
  const sections = t.sections.map((section) => {
    const lessons = section.lessons.map((lesson) => {
      if (lesson.id !== lessonId || lesson.bunnyStatus === status) return lesson;
      changed = true;
      return { ...lesson, bunnyStatus: status };
    });
    return lessons === section.lessons ? section : { ...section, lessons };
  });
  return changed ? { sections } : t;
}

// F11 — pure patch for the per-lesson publish/draft toggle: updates only the
// matching lesson's `published`, leaving everything else untouched. Mirrors
// patchLessonStatus's shape above.
function patchLessonPublished(
  t: AdminCourseTree,
  lessonId: string,
  published: boolean,
): AdminCourseTree {
  return {
    sections: t.sections.map((section) => ({
      ...section,
      lessons: section.lessons.map((lesson) =>
        lesson.id === lessonId ? { ...lesson, published } : lesson,
      ),
    })),
  };
}

function patchSwapNode(
  t: AdminCourseTree,
  nodeId: string,
  direction: "up" | "down",
): AdminCourseTree {
  const sectionIndex = t.sections.findIndex((s) => s.id === nodeId);
  if (sectionIndex !== -1) {
    const swapped = swapInArray(t.sections, sectionIndex, direction);
    return swapped ? { sections: swapped } : t;
  }
  return {
    sections: t.sections.map((section) => {
      const lessonIndex = section.lessons.findIndex((l) => l.id === nodeId);
      if (lessonIndex === -1) return section;
      const swapped = swapInArray(section.lessons, lessonIndex, direction);
      return swapped ? { ...section, lessons: swapped } : section;
    }),
  };
}

export function CourseTreeEditor({
  courseId,
  tree: treeProp,
  isAdmin,
  // F11 — course-level publish/draft. Optional with a `true` default so the
  // large body of existing call sites/tests (created before this field
  // existed) keep compiling and rendering as an already-published course;
  // the real admin page always passes the course's actual `published` value.
  coursePublished: coursePublishedProp = true,
}: {
  courseId: string;
  tree: AdminCourseTree;
  isAdmin: boolean;
  coursePublished?: boolean;
}) {
  const router = useRouter();
  // T1 — local tree mirror. Local state is now authoritative (D1 groundwork
  // for optimistic UI in a later slice); deliberately `useState`, not
  // `useOptimistic`. Behavior is unchanged in this slice — nothing besides
  // the initial value writes to `tree` yet.
  const [tree, setTree] = useState(treeProp);
  // T2 — D2: resync the mirror whenever the server prop changes identity.
  // Prop identity only changes after a `router.refresh()` re-fetches the
  // page (the error/catch paths below, and the still-refresh-based
  // create/upload paths). Normal optimistic edits never refresh, so they
  // never hit this. Set-state-during-render is the documented React
  // pattern for "adjust state when a prop changes" — deliberately not a
  // useEffect, which would flash the stale mirror for a frame first.
  const [serverTree, setServerTree] = useState(treeProp);
  if (serverTree !== treeProp) {
    setServerTree(treeProp);
    setTree(treeProp);
  }
  // F11 — same D2 resync idiom as the tree mirror above, for the course-level
  // publish/draft flag: local state is authoritative for optimistic toggling,
  // resynced whenever the server prop changes (a `router.refresh()` after an
  // error/throw path).
  const [coursePublished, setCoursePublishedState] = useState(coursePublishedProp);
  const [serverCoursePublished, setServerCoursePublished] = useState(coursePublishedProp);
  if (serverCoursePublished !== coursePublishedProp) {
    setServerCoursePublished(coursePublishedProp);
    setCoursePublishedState(coursePublishedProp);
  }
  const [coursePublishPending, setCoursePublishPending] = useState(false);
  const [coursePublishMessage, setCoursePublishMessage] = useState<string | null>(null);
  // F11 — per-lesson inline success confirmation, keyed by lesson id.
  const [lessonPublishMessage, setLessonPublishMessage] = useState<Record<string, string>>({});
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [lessonDrafts, setLessonDrafts] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  // T1 — per-node pending map, replacing the old single global `pending`
  // boolean. Keyed by node id for existing sections/lessons; the
  // add-section form and each section's add-lesson form aren't tied to an
  // existing node id, so they use dedicated sentinel keys (see
  // ADD_SECTION_PENDING_KEY / the sectionId itself for add-lesson).
  const [pendingNodes, setPendingNodes] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<Record<string, LessonUpload>>({});
  // T4 — serialized reorder write-queue. Refs (not state) so the drain loop
  // reads/writes them synchronously and free of stale closures, and so a
  // re-render never resets an in-flight queue. Each ↑/↓ swaps the mirror
  // instantly and enqueues one reorder write; the queue drains ONE AT A TIME
  // (never fire the next reorderNodeAction until the previous resolves) so
  // overlapping writes can't read stale DB order and corrupt the swap.
  const reorderQueue = useRef<Array<{ nodeId: string; direction: "up" | "down" }>>([]);
  const reorderDraining = useRef(false);
  // Server order captured at the start of a drain batch; a mid-queue failure
  // reverts the mirror to it, then refreshes to reconcile with real truth.
  const reorderRevertSnapshot = useRef<AdminCourseTree | null>(null);

  // T1 (PR-3B) — recurring status poll. Any lesson still non-terminal
  // (uploading/processing) is polled every 5s until it reaches a terminal
  // status (finished/errored) or the component unmounts. Derived entirely
  // from the mirror, so it engages both on mount (already-pending lessons)
  // and after an upload (onSuccess → router.refresh reseeds the mirror via
  // the D2 resync above, which re-triggers this). Best-effort: a rejected or
  // {ok:false} refresh is swallowed and retried on the next tick.
  //
  // The effect deps are a STABLE serialization of the pending-lesson id set
  // (pendingKey), NOT the tree/array identity: every setTree makes a new tree
  // object, so keying on identity would tear down + recreate the interval on
  // every unchanged-status tick, resetting the 5s timer so the poll would
  // never fire twice. Keying on the sorted-id string means the interval
  // survives unchanged ticks and only re-subscribes when the pending set
  // actually shrinks (a lesson went terminal) or empties.
  const pendingLessonIds = useMemo(
    () =>
      tree.sections.flatMap((section) =>
        section.lessons
          .filter(
            (lesson) =>
              lesson.bunnyVideoId !== null &&
              (lesson.bunnyStatus === "uploading" || lesson.bunnyStatus === "processing"),
          )
          .map((lesson) => lesson.id),
      ),
    [tree],
  );
  const pendingKey = [...pendingLessonIds].sort().join(",");
  useEffect(() => {
    if (pendingLessonIds.length === 0) return;
    const interval = setInterval(() => {
      for (const lessonId of pendingLessonIds) {
        refreshStatusAction({ lessonId })
          .then((res) => {
            if (res.ok) setTree((t) => patchLessonStatus(t, lessonId, res.status));
          })
          .catch(() => {});
      }
    }, 5000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey]);

  // Layer 3 — upload-liveness heartbeat. Keeps the server's upload deadline
  // (bunnyUploadExpiresAt, extended by GRACE_MS per beat — see
  // heartbeatUploadAction) alive for as long as a tus transfer is actively
  // running in THIS tab. A dead client (closed tab, crashed process, network
  // black hole) simply stops calling; the deadline lapses in ~90s and the
  // existing server-side expiry floor flips the row to "errored" on its own.
  //
  // SAFETY-CRITICAL: derived STRICTLY from the client-LOCAL `uploads` state
  // (phase === "uploading"), never from the mirror's `lesson.bunnyStatus`. A
  // second tab that's merely VIEWING a lesson another tab/session is
  // uploading also sees `bunnyStatus === "uploading"` in its mirror but has
  // no local `uploads[id]` entry — if this were keyed on the mirror, that
  // viewing tab would keep beating a dead upload's deadline alive forever,
  // permanently defeating the recovery floor. Only "uploading" counts (not
  // "creating" — no tus transfer is running yet; the mint's now+90s deadline
  // already covers that gap — and not "error", which is terminal).
  //
  // Started the instant a lesson's phase becomes "uploading" (via
  // onProgress); torn down when it goes terminal (onSuccess/onError delete or
  // replace the phase) or the component unmounts. Same stable-key idiom as
  // the 5s poll above: `heartbeatKey` is a sorted-id string, not tree/array
  // identity, so the interval survives unrelated re-renders and only
  // re-subscribes when the actively-uploading set actually changes.
  const uploadingLessonIds = Object.keys(uploads).filter(
    (id) => uploads[id]?.phase === "uploading",
  );
  const heartbeatKey = [...uploadingLessonIds].sort().join(",");
  useEffect(() => {
    if (uploadingLessonIds.length === 0) return;
    const interval = setInterval(() => {
      for (const lessonId of uploadingLessonIds) {
        void heartbeatUploadAction({ lessonId }).catch(() => {});
      }
    }, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heartbeatKey]);

  function setPendingNode(id: string) {
    setPendingNodes((prev) => ({ ...prev, [id]: true }));
  }

  function clearPendingNode(id: string) {
    setPendingNodes((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  // T3 — D3: optimistic create. Insert a temp-id row into the mirror
  // immediately (and clear the draft), mark it pending so its own controls
  // stay disabled, then fire the action in the background. Success
  // reconciles the temp id to the real one in place (no refresh — the
  // mirror IS the new truth, same idiom as runMutation). Failure/throw
  // reverts by removing the temp row, restores the typed title to the draft
  // (so a refused add isn't retyped), and refreshes (D2 resync reseeds from
  // the server), mirroring rename/delete's error path.
  async function handleAddSection(e: React.FormEvent) {
    e.preventDefault();
    const title = newSectionTitle;
    const tempId = nextTempId();
    setError(null);
    setNewSectionTitle("");
    setTree((t) => patchAddSection(t, tempId, title));
    setPendingNode(ADD_SECTION_PENDING_KEY);
    setPendingNode(tempId);
    try {
      const res = await createSectionAction({ courseId, title });
      if (res.ok) {
        setTree((t) => patchReconcileId(t, tempId, res.nodeId));
      } else {
        setTree((t) => patchRemoveNode(t, tempId));
        setNewSectionTitle(title);
        setError(reasonText(res.reason));
        router.refresh();
      }
    } catch {
      setTree((t) => patchRemoveNode(t, tempId));
      setNewSectionTitle(title);
      setError("Something went wrong. Refresh and try again.");
      router.refresh();
    } finally {
      clearPendingNode(ADD_SECTION_PENDING_KEY);
      clearPendingNode(tempId);
    }
  }

  async function handleAddLesson(e: React.FormEvent, sectionId: string) {
    e.preventDefault();
    const title = lessonDrafts[sectionId] ?? "";
    const tempId = nextTempId();
    setError(null);
    setLessonDrafts((prev) => ({ ...prev, [sectionId]: "" }));
    setTree((t) => patchAddLesson(t, sectionId, tempId, title));
    setPendingNode(sectionId);
    setPendingNode(tempId);
    try {
      const res = await createLessonAction({ sectionId, title });
      if (res.ok) {
        setTree((t) => patchReconcileId(t, tempId, res.nodeId));
      } else {
        setTree((t) => patchRemoveNode(t, tempId));
        setLessonDrafts((prev) => ({ ...prev, [sectionId]: title }));
        setError(reasonText(res.reason));
        router.refresh();
      }
    } catch {
      setTree((t) => patchRemoveNode(t, tempId));
      setLessonDrafts((prev) => ({ ...prev, [sectionId]: title }));
      setError("Something went wrong. Refresh and try again.");
      router.refresh();
    } finally {
      clearPendingNode(sectionId);
      clearPendingNode(tempId);
    }
  }

  function startEdit(node: { id: string; title: string }) {
    setError(null);
    setEditing({ id: node.id, title: node.title });
  }

  // T2 — D4: shared optimistic-mutation runner for rename + delete. Applies
  // the patch to the local mirror instantly, fires the action, and either
  // commits (no refresh — the mirror IS the new truth) or reverts to the
  // pre-edit snapshot and refreshes from the server (D2 resync picks the
  // reverted tree back up to the real server state).
  async function runMutation(opts: {
    nodeKey: string;
    optimistic: (t: AdminCourseTree) => AdminCourseTree;
    action: () => Promise<{ ok: true } | { ok: false; reason: string }>;
    onOk?: () => void;
  }) {
    const snapshot = tree;
    setError(null);
    setTree(opts.optimistic(tree));
    setPendingNode(opts.nodeKey);
    try {
      const res = await opts.action();
      if (res.ok) {
        opts.onOk?.();
      } else {
        setTree(snapshot);
        setError(reasonText(res.reason));
        router.refresh();
      }
    } catch {
      setTree(snapshot);
      setError("Something went wrong. Refresh and try again.");
      router.refresh();
    } finally {
      clearPendingNode(opts.nodeKey);
    }
  }

  async function submitRename(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const nodeId = editing.id;
    const title = editing.title;
    await runMutation({
      nodeKey: nodeId,
      optimistic: (t) => patchRenameTitle(t, nodeId, title),
      action: () => renameNodeAction({ nodeId, title }),
      onOk: () => setEditing(null),
    });
  }

  async function handleDelete(nodeId: string) {
    await runMutation({
      nodeKey: nodeId,
      optimistic: (t) => patchRemoveNode(t, nodeId),
      action: () => deleteNodeAction({ nodeId }),
      onOk: () => setConfirmDeleteId(null),
    });
  }

  // F11 — per-lesson publish/draft toggle. Reuses the same optimistic
  // runMutation runner as rename/delete: flip the mirror instantly, fire the
  // action, and either keep it (success — plus an inline role="status"
  // confirmation, cleared per-lesson so a later action doesn't show stale
  // text) or revert + surface the shared role="alert" error + refresh.
  async function handleToggleLessonPublish(lesson: AdminLessonRow) {
    const nextPublished = !lesson.published;
    setLessonPublishMessage((prev) => {
      const next = { ...prev };
      delete next[lesson.id];
      return next;
    });
    await runMutation({
      nodeKey: lesson.id,
      optimistic: (t) => patchLessonPublished(t, lesson.id, nextPublished),
      action: () => setLessonPublishedAction({ lessonId: lesson.id, published: nextPublished }),
      onOk: () =>
        setLessonPublishMessage((prev) => ({
          ...prev,
          [lesson.id]: nextPublished ? "Lesson published." : "Lesson set to draft.",
        })),
    });
  }

  // F11 — course-level publish/draft toggle. Not part of `tree`, so it can't
  // go through runMutation (which patches the tree mirror) — this is the same
  // instant-flip / revert-on-refusal-or-throw / refresh idiom, hand-rolled
  // for the standalone `coursePublished` flag.
  async function handleToggleCoursePublish() {
    const nextPublished = !coursePublished;
    const snapshot = coursePublished;
    setError(null);
    setCoursePublishMessage(null);
    setCoursePublishedState(nextPublished);
    setCoursePublishPending(true);
    try {
      const res = await setCoursePublishedAction({ courseId, published: nextPublished });
      if (res.ok) {
        setCoursePublishMessage(nextPublished ? "Course published." : "Course set to draft.");
      } else {
        setCoursePublishedState(snapshot);
        setError(reasonText(res.reason));
        router.refresh();
      }
    } catch {
      setCoursePublishedState(snapshot);
      setError("Something went wrong. Refresh and try again.");
      router.refresh();
    } finally {
      setCoursePublishPending(false);
    }
  }

  // T8 — per-lesson video upload. This intentionally never touches
  // `pendingNodes`: the upload runs alongside the rest of the tree staying
  // fully interactive.
  async function handleVideoFile(lesson: AdminLessonRow, file: File) {
    setUploads((u) => ({ ...u, [lesson.id]: { phase: "creating", progress: 0 } }));

    let res;
    try {
      res = await createVideoAction({ lessonId: lesson.id, title: lesson.title });
    } catch {
      setUploads((u) => ({
        ...u,
        [lesson.id]: { phase: "error", progress: 0, message: "Something went wrong." },
      }));
      return;
    }

    if (!res.ok) {
      // F1 — "misconfigured" is role-branched (an admin can fix it, a
      // teacher can't), so it's handled separately from the shared
      // REASON_COPY/reasonText lookup used for every other reason.
      const message =
        res.reason === "misconfigured" ? misconfiguredUploadCopy(isAdmin) : reasonText(res.reason);
      setUploads((u) => ({
        ...u,
        [lesson.id]: { phase: "error", progress: 0, message },
      }));
      // Best-effort: createVideoAction persisted a guid + "uploading" but
      // minting failed (e.g. "misconfigured"), so the deadline was never set
      // — bunnyUploadExpiresAt stays null and the expiry floor can NEVER
      // fire, leaving the row stuck "uploading" forever (not even the 1h
      // fallback applies). This sets a deadline so recovery can work.
      void markUploadInterruptedAction({ lessonId: lesson.id }).catch(() => {});
      return;
    }

    const { endpoint, libraryId, guid, signature, expiration } = res.upload;
    const upload = new tus.Upload(file, {
      endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: {
        AuthorizationSignature: signature,
        AuthorizationExpire: String(expiration),
        LibraryId: libraryId,
        VideoId: guid,
      },
      metadata: { filetype: file.type, title: lesson.title },
      onError: () => {
        setUploads((u) => ({
          ...u,
          [lesson.id]: { phase: "error", progress: 0, message: "Upload failed. Retry." },
        }));
        // Best-effort: persist the interrupted-upload knowledge by tightening
        // the deadline. The server does a live Bunny read before flipping to
        // errored, so a completed upload passes through untouched — this
        // can't cause a false failure.
        void markUploadInterruptedAction({ lessonId: lesson.id }).catch(() => {});
      },
      onProgress: (sent, total) => {
        setUploads((u) => ({
          ...u,
          [lesson.id]: {
            phase: "uploading",
            progress: total > 0 ? Math.round((sent / total) * 100) : 0,
          },
        }));
      },
      onSuccess: async () => {
        try {
          await refreshStatusAction({ lessonId: lesson.id });
        } catch {
          // Best-effort status refresh — 3B owns poll/reconcile if this fails.
        }
        setUploads((u) => {
          const next = { ...u };
          delete next[lesson.id];
          return next;
        });
        router.refresh();
      },
    });
    upload.start();
  }

  // T4 — optimistic reorder. Swap the mirror immediately (so rapid ↑/↓ feels
  // instant and never disables the node), then enqueue the server write. The
  // node is deliberately NOT marked pending: dead buttons are exactly what we
  // removed. Boundary disables update on their own as the swap moves the node.
  function handleReorder(nodeId: string, direction: "up" | "down") {
    setError(null);
    // Snapshot server order only when starting a fresh batch, before any
    // optimistic swap in this batch is applied.
    if (!reorderDraining.current && reorderQueue.current.length === 0) {
      reorderRevertSnapshot.current = tree;
    }
    setTree((t) => patchSwapNode(t, nodeId, direction));
    reorderQueue.current.push({ nodeId, direction });
    void drainReorderQueue();
  }

  async function drainReorderQueue() {
    if (reorderDraining.current) return;
    reorderDraining.current = true;
    try {
      while (reorderQueue.current.length > 0) {
        const item = reorderQueue.current.shift()!;
        let res: { ok: true } | { ok: false; reason: string };
        try {
          res = await reorderNodeAction(item);
        } catch {
          reorderQueue.current = [];
          if (reorderRevertSnapshot.current) setTree(reorderRevertSnapshot.current);
          setError("Something went wrong. Refresh and try again.");
          router.refresh();
          break;
        }
        if (!res.ok) {
          // Mid-queue refusal: halt, revert the whole batch to server order,
          // and refresh so D2 reseeds the mirror from real DB truth.
          reorderQueue.current = [];
          if (reorderRevertSnapshot.current) setTree(reorderRevertSnapshot.current);
          setError(reasonText(res.reason));
          router.refresh();
          break;
        }
        // Success: keep the optimistic order — no per-item refresh.
      }
    } finally {
      reorderDraining.current = false;
      reorderRevertSnapshot.current = null;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Course content</h2>
          <p className="text-sm text-muted-foreground">
            Organize sections and lessons. Deleting a section also deletes its lessons.
          </p>
          {!coursePublished && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warning" />
              Draft — not visible to students.
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Button
            type="button"
            variant={coursePublished ? "outline" : "default"}
            size="sm"
            aria-label={coursePublished ? "Unpublish course" : "Publish course"}
            disabled={coursePublishPending}
            onClick={() => void handleToggleCoursePublish()}
          >
            {coursePublished ? "Unpublish course" : "Publish course"}
          </Button>
          {coursePublishMessage && (
            <p role="status" className="text-xs text-muted-foreground">
              {coursePublishMessage}
            </p>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {tree.sections.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No sections yet. Add a section to get started — sections hold lessons, and each lesson
          holds one video.
        </p>
      ) : (
        <ul className="space-y-4">
          {tree.sections.map((section, sectionIndex) => (
            <li key={section.id} className="space-y-3 rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {editing?.id === section.id ? (
                  <form onSubmit={submitRename} className="flex min-w-0 flex-1 items-center gap-2">
                    <Input
                      aria-label={`Rename section ${section.title}`}
                      value={editing.title}
                      onChange={(e) => setEditing({ id: section.id, title: e.target.value })}
                      className="min-w-0"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!!pendingNodes[editing.id] || editing.title.trim() === ""}
                    >
                      Save
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <>
                    <h3 className="min-w-0 break-words font-medium">{section.title}</h3>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Move section ${section.title} up`}
                        disabled={!!pendingNodes[section.id] || sectionIndex === 0}
                        onClick={() => void handleReorder(section.id, "up")}
                      >
                        ↑
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Move section ${section.title} down`}
                        disabled={!!pendingNodes[section.id] || sectionIndex === tree.sections.length - 1}
                        onClick={() => void handleReorder(section.id, "down")}
                      >
                        ↓
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Rename section ${section.title}`}
                        disabled={!!pendingNodes[section.id]}
                        onClick={() => startEdit(section)}
                      >
                        Rename
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        aria-label={`Delete section ${section.title}`}
                        disabled={!!pendingNodes[section.id]}
                        onClick={() => setConfirmDeleteId(section.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </>
                )}
              </div>

              {confirmDeleteId === section.id && (
                <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  <p className="text-sm text-destructive">
                    Delete “{section.title}” and its {section.lessons.length} lesson
                    {section.lessons.length === 1 ? "" : "s"}? This cannot be undone.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={!!pendingNodes[section.id]}
                      onClick={() => void handleDelete(section.id)}
                    >
                      Confirm delete
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setConfirmDeleteId(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {section.lessons.length === 0 ? (
                <p className="pl-4 text-sm text-muted-foreground">
                  No lessons yet — add a lesson to hold a video.
                </p>
              ) : (
                <ul className="space-y-2 pl-4">
                  {section.lessons.map((lesson, lessonIndex) => (
                    <li
                      key={lesson.id}
                      className="space-y-2 rounded-lg border border-border/60 px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {editing?.id === lesson.id ? (
                          <form onSubmit={submitRename} className="flex min-w-0 flex-1 items-center gap-2">
                            <Input
                              aria-label={`Rename lesson ${lesson.title}`}
                              value={editing.title}
                              onChange={(e) => setEditing({ id: lesson.id, title: e.target.value })}
                              className="min-w-0"
                            />
                            <Button
                              type="submit"
                              size="sm"
                              disabled={!!pendingNodes[editing.id] || editing.title.trim() === ""}
                            >
                              Save
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setEditing(null)}
                            >
                              Cancel
                            </Button>
                          </form>
                        ) : (
                          <>
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="min-w-0 break-words text-sm">{lesson.title}</span>
                              {formatLessonDuration(lesson.durationSeconds) && (
                                <span className="text-xs text-muted-foreground">
                                  {formatLessonDuration(lesson.durationSeconds)}
                                </span>
                              )}
                              {!lesson.published && (
                                <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-ink">
                                  Draft
                                </span>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon-sm"
                                aria-label={`Move lesson ${lesson.title} up`}
                                disabled={!!pendingNodes[lesson.id] || lessonIndex === 0}
                                onClick={() => void handleReorder(lesson.id, "up")}
                              >
                                ↑
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon-sm"
                                aria-label={`Move lesson ${lesson.title} down`}
                                disabled={
                                  !!pendingNodes[lesson.id] ||
                                  lessonIndex === section.lessons.length - 1
                                }
                                onClick={() => void handleReorder(lesson.id, "down")}
                              >
                                ↓
                              </Button>
                              {lesson.bunnyVideoId !== null &&
                              lesson.bunnyStatus === "finished" ? (
                                <Link
                                  href={`/admin/courses/${courseId}/lessons/${lesson.id}/chapters`}
                                  aria-label={`Edit chapters for ${lesson.title}`}
                                  className={buttonVariants({ variant: "outline", size: "sm" })}
                                >
                                  Edit chapters
                                </Link>
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-label={`Edit chapters for ${lesson.title}`}
                                  disabled
                                  title="Upload a video first"
                                >
                                  Edit chapters
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={
                                  lesson.published
                                    ? `Unpublish lesson ${lesson.title}`
                                    : `Publish lesson ${lesson.title}`
                                }
                                disabled={!!pendingNodes[lesson.id]}
                                onClick={() => void handleToggleLessonPublish(lesson)}
                              >
                                {lesson.published ? "Unpublish" : "Publish"}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={`Rename lesson ${lesson.title}`}
                                disabled={!!pendingNodes[lesson.id]}
                                onClick={() => startEdit(lesson)}
                              >
                                Rename
                              </Button>
                              <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                aria-label={`Delete lesson ${lesson.title}`}
                                disabled={!!pendingNodes[lesson.id]}
                                onClick={() => setConfirmDeleteId(lesson.id)}
                              >
                                Delete
                              </Button>
                            </div>
                          </>
                        )}
                      </div>

                      {lessonPublishMessage[lesson.id] && (
                        <p role="status" className="text-xs text-muted-foreground">
                          {lessonPublishMessage[lesson.id]}
                        </p>
                      )}

                      {confirmDeleteId === lesson.id && (
                        <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                          <p className="text-sm text-destructive">
                            Delete “{lesson.title}”? This cannot be undone.
                          </p>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={!!pendingNodes[lesson.id]}
                              onClick={() => void handleDelete(lesson.id)}
                            >
                              Confirm delete
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}

                      {(() => {
                        const upload = uploads[lesson.id];

                        if (upload && upload.phase === "error") {
                          return (
                            <div className="space-y-1">
                              <p role="alert" className="text-sm text-destructive">
                                {upload.message}
                              </p>
                              <label className={buttonVariants({ variant: "outline", size: "sm" })}>
                                Retry
                                <input
                                  type="file"
                                  accept="video/*"
                                  className="sr-only"
                                  aria-label={`Upload video for ${lesson.title}`}
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = "";
                                    if (file) void handleVideoFile(lesson, file);
                                  }}
                                />
                              </label>
                            </div>
                          );
                        }

                        if (upload && upload.phase === "creating") {
                          return <p className="text-sm text-muted-foreground">Preparing…</p>;
                        }

                        if (upload && upload.phase === "uploading") {
                          return (
                            <div className="space-y-1">
                              <progress
                                role="progressbar"
                                aria-valuenow={upload.progress}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                value={upload.progress}
                                max={100}
                                className="w-full"
                              />
                              <p className="text-sm text-muted-foreground">
                                Uploading {upload.progress}%
                              </p>
                            </div>
                          );
                        }

                        if (lesson.bunnyVideoId !== null) {
                          // T2 (PR-3B) — an errored lesson (no in-flight
                          // upload entry — e.g. discovered on load/poll) gets
                          // the same destructive alert + recovery affordance
                          // as the in-flight upload.phase === "error" branch
                          // above, so a failed video isn't a dead end.
                          if (lesson.bunnyStatus === "errored") {
                            return (
                              <div className="space-y-1">
                                <p role="alert" className="text-sm text-destructive">
                                  {statusBadgeText(lesson.bunnyStatus)}
                                </p>
                                <label className={buttonVariants({ variant: "outline", size: "sm" })}>
                                  Re-upload
                                  <input
                                    type="file"
                                    accept="video/*"
                                    className="sr-only"
                                    aria-label={`Re-upload video for ${lesson.title}`}
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      e.target.value = "";
                                      if (file) void handleVideoFile(lesson, file);
                                    }}
                                  />
                                </label>
                              </div>
                            );
                          }
                          return (
                            <p
                              role="status"
                              aria-live="polite"
                              className="text-sm text-muted-foreground"
                            >
                              {statusBadgeText(lesson.bunnyStatus)}
                            </p>
                          );
                        }

                        return (
                          <label className={buttonVariants({ variant: "outline", size: "sm" })}>
                            Add video
                            <input
                              type="file"
                              accept="video/*"
                              className="sr-only"
                              aria-label={`Upload video for ${lesson.title}`}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (file) void handleVideoFile(lesson, file);
                              }}
                            />
                          </label>
                        );
                      })()}
                    </li>
                  ))}
                </ul>
              )}

              <form
                onSubmit={(e) => void handleAddLesson(e, section.id)}
                className="flex items-center gap-2 pl-4"
              >
                <Input
                  aria-label={`New lesson title for ${section.title}`}
                  placeholder="New lesson title"
                  value={lessonDrafts[section.id] ?? ""}
                  onChange={(e) =>
                    setLessonDrafts((prev) => ({ ...prev, [section.id]: e.target.value }))
                  }
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={!!pendingNodes[section.id] || (lessonDrafts[section.id] ?? "").trim() === ""}
                >
                  Add lesson
                </Button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={(e) => void handleAddSection(e)} className="flex items-center gap-2">
        <Input
          aria-label="New section title"
          placeholder="New section title"
          value={newSectionTitle}
          onChange={(e) => setNewSectionTitle(e.target.value)}
        />
        <Button
          type="submit"
          disabled={!!pendingNodes[ADD_SECTION_PENDING_KEY] || newSectionTitle.trim() === ""}
        >
          Add section
        </Button>
      </form>
    </div>
  );
}
