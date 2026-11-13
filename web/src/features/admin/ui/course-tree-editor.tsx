"use client";

// T5-ui — CourseTreeEditor: the admin course-authoring tree (sections +
// lessons). Wires the T5 server actions (createSectionAction/
// createLessonAction/renameNodeAction/deleteNodeAction/reorderNodeAction) —
// the real authorization boundary is content-node-core.ts; this is only the
// surface, mirroring the sibling admin forms' idiom (course-editor-form.tsx,
// enroll-form.tsx): call the action, surface `{ok:false}` reasons via
// authzReasonCopy, and on success call router.refresh() so the server-loaded
// tree (course-tree.ts, read by the page) is re-fetched with the new data —
// same refresh-after-mutation idiom as account-footer.tsx/sign-out-button.tsx.
//
// Delete uses a light inline confirm (D13: sections/lessons delete freely —
// this is NOT the heavy type-to-confirm reserved for whole-course delete in
// course-delete-section.tsx). T1 — busy-tracking is per-node (`pendingNodes`),
// keyed by node id (plus sentinel keys for the add-section/add-lesson forms,
// which aren't tied to an existing node id) — see the state declarations
// below. This is optimistic-UI groundwork (later slices); behavior here is
// otherwise unchanged from the original single-flag `pending` model.

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as tus from "tus-js-client";

import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { SectionCollapse } from "@/shared/ui/section-collapse";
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
import {
  AddRowButton,
  LessonActions,
  SectionActions,
  UploadBlock,
  addLessonRowLabel,
  addSectionRowLabel,
  sectionCollapseLabel,
} from "./course-tree-row";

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
export type LessonUpload =
  | { phase: "creating"; progress: number }
  | { phase: "uploading"; progress: number }
  | { phase: "error"; progress: number; message: string };

function reasonText(reason: string): string {
  return REASON_COPY[reason] ?? "Something went wrong.";
}

interface EditTarget {
  id: string;
  title: string;
}

// Layer 3 — client heartbeat cadence for the upload-liveness deadline. The
// server's GRACE_MS is 90s (3 intervals), so a single dropped beat (a slow
// tick, a backgrounded/throttled tab) is tolerated without the deadline
// lapsing.
const HEARTBEAT_INTERVAL_MS = 30_000;

// 3b — draft-id generator for the local-only "Add row" flow. A fresh node is
// inserted into the tree mirror with one of these ids the instant "Add row"
// is clicked, and it stays purely local (no server call) until the user
// actually hits Save — see submitDraftCreate below. Distinct prefix from any
// server id, and distinct from content-video's own temp-id idiom
// (chapter-authoring-panel.tsx's `__tmp_chapter_`) so the two schemes can
// never collide even though neither reads the other's ids.
let draftIdCounter = 0;
function nextDraftId(): string {
  draftIdCounter += 1;
  return `__draft_${draftIdCounter}`;
}
function isDraftId(id: string): boolean {
  return id.startsWith("__draft_");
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

  // 3b — discard an in-progress, never-saved draft row. `editing` is single-
  // valued, so starting a rename or a second "Add row" while an unsaved
  // draft exists would otherwise abandon it in place — a real node in the
  // mirror with an empty title, with nothing pointing `editing` at it
  // anymore. Called at the top of startEdit, from every rename-form Cancel
  // button, and from the blur-away handler below. A no-op whenever `editing`
  // is null or points at a REAL (non-draft) rename in progress, so it's safe
  // to call unconditionally from all of those call sites.
  function discardDraftIfAny() {
    if (editing && isDraftId(editing.id)) {
      setTree((t) => patchRemoveNode(t, editing.id));
    }
  }

  // 3b — "Add row": insert a draft node into the mirror with an empty title
  // and immediately make it the `editing` target. This is purely local —
  // patchAddSection/patchAddLesson are the SAME pure patch helpers optimistic
  // create used, just with an empty title and a draft id instead of a temp
  // id — so no server call happens until the user hits Save (submitRename ->
  // submitDraftCreate below). Any previously-abandoned draft is discarded
  // first, matching startEdit's rule.
  //
  // Guarded against a REAL rename in progress elsewhere: `editing` is
  // single-valued, so setting it to the new draft would otherwise silently
  // discard a typed-but-unsaved rename with no warning. The Add-row buttons
  // are already disabled in that state (`addRowDisabled` below); this early
  // return is defense-in-depth for any other call path.
  function handleAddSectionRow() {
    if (editing && !isDraftId(editing.id)) return;
    discardDraftIfAny();
    setError(null);
    const draftId = nextDraftId();
    setTree((t) => patchAddSection(t, draftId, ""));
    setEditing({ id: draftId, title: "" });
  }

  function handleAddLessonRow(sectionId: string) {
    if (editing && !isDraftId(editing.id)) return;
    discardDraftIfAny();
    setError(null);
    const draftId = nextDraftId();
    setTree((t) => patchAddLesson(t, sectionId, draftId, ""));
    setEditing({ id: draftId, title: "" });
  }

  function startEdit(node: { id: string; title: string }) {
    discardDraftIfAny();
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

  // 3b — a draft's Save goes through the REAL create actions instead of
  // renameNodeAction (a draft id was never sent to the server — there is
  // nothing to rename). Which action to call is derived from where the
  // draft id currently sits in the mirror: a top-level `tree.sections` id is
  // a section draft, one nested under some section's `lessons` is a lesson
  // draft under that section.
  //
  // THE TRAP: on refusal or throw, this deliberately does NOT call
  // router.refresh() (unlike every other mutation path in this file,
  // including the optimistic-create path this replaced). The D2 resync
  // effect above (`if (serverTree !== treeProp) { setTree(treeProp) }`)
  // replaces the ENTIRE local mirror with server truth the instant a
  // refresh lands — and a draft never existed server-side, so a refresh
  // here would silently wipe the user's in-progress typed title out from
  // under them. Instead: show the error, leave the draft row + `editing`
  // state exactly as they were so the user can just hit Save again or
  // explicitly Cancel.
  async function submitDraftCreate() {
    if (!editing) return;
    const draftId = editing.id;
    const title = editing.title;
    const isSectionDraft = tree.sections.some((section) => section.id === draftId);
    const parentSection = isSectionDraft
      ? null
      : tree.sections.find((section) => section.lessons.some((lesson) => lesson.id === draftId));
    if (!isSectionDraft && !parentSection) return; // invariant guard — should be unreachable

    setError(null);
    setPendingNode(draftId);
    try {
      const res = isSectionDraft
        ? await createSectionAction({ courseId, title })
        : await createLessonAction({ sectionId: parentSection!.id, title });
      if (res.ok) {
        // The draft was inserted with an EMPTY title (Add row starts blank);
        // everything typed since then only lived in `editing.title`, never
        // in the tree mirror (there was no rename-in-place to patch it with
        // until now). Carry the typed title into the mirror in the same
        // patch pass that swaps the draft id for the real one.
        setTree((t) => patchReconcileId(patchRenameTitle(t, draftId, title), draftId, res.nodeId));
        setEditing(null);
      } else {
        setError(reasonText(res.reason));
      }
    } catch {
      setError("Something went wrong. Try saving again.");
    } finally {
      clearPendingNode(draftId);
    }
  }

  async function submitRename(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    if (isDraftId(editing.id)) {
      await submitDraftCreate();
      return;
    }
    const nodeId = editing.id;
    const title = editing.title;
    await runMutation({
      nodeKey: nodeId,
      optimistic: (t) => patchRenameTitle(t, nodeId, title),
      action: () => renameNodeAction({ nodeId, title }),
      onOk: () => setEditing(null),
    });
  }

  // 3b — blur-away discard. `e.relatedTarget` is the element gaining focus;
  // `e.currentTarget.contains(...)` distinguishes focus moving WITHIN the
  // form (Input -> Save/Cancel — keep the draft) from focus truly leaving it
  // (discard). A no-op whenever `editing` isn't a draft, so it's safe to
  // wire onto both the section and lesson rename forms unconditionally —
  // it must never interfere with a REAL rename in progress.
  function handleRenameFormBlur(e: React.FocusEvent<HTMLFormElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    if (!editing || !isDraftId(editing.id)) return;
    discardDraftIfAny();
    setEditing(null);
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

  // 3b — guards "Add row" while a draft's Save is already in flight: without
  // this, clicking "Add row" again mid-submit would call discardDraftIfAny
  // and rip the very node out of the mirror that submitDraftCreate is
  // awaiting a server id for, orphaning the real row it creates (reconcile
  // would find nothing to swap onto).
  const draftSubmitting = !!editing && isDraftId(editing.id) && !!pendingNodes[editing.id];

  // Guards "Add row" while a REAL (non-draft) rename is in progress
  // elsewhere: handleAddSectionRow/handleAddLessonRow both end by pointing
  // `editing` at the new draft, which — with nothing stopping them — would
  // silently blow away whatever rename was in progress (typed-but-unsaved
  // title just vanishes, no warning). `editing` is single-valued by design,
  // so the fix is to block Add row outright rather than let it clobber.
  const realRenameInProgress = !!editing && !isDraftId(editing.id);
  const addRowDisabled = draftSubmitting || realRenameInProgress;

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
        <div className="space-y-6">
          {tree.sections.map((section, sectionIndex) => (
            <SectionCollapse
              key={section.id}
              triggerLabel={sectionCollapseLabel(section.title)}
              header={
                <div className="min-w-0 flex-1 space-y-2">
                  {editing?.id === section.id ? (
                    <form
                      onSubmit={submitRename}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={handleRenameFormBlur}
                      className="flex min-w-0 items-center gap-2"
                    >
                      <Input
                        aria-label={`Rename section ${section.title}`}
                        value={editing.title}
                        onChange={(e) => setEditing({ id: section.id, title: e.target.value })}
                        autoFocus={isDraftId(editing.id)}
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
                        onClick={() => {
                          discardDraftIfAny();
                          setEditing(null);
                        }}
                      >
                        Cancel
                      </Button>
                    </form>
                  ) : (
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary/60 px-4 py-3">
                      <h3 className="min-w-0 break-words font-heading font-semibold tracking-tight">
                        {section.title}
                      </h3>
                      <SectionActions
                        title={section.title}
                        index={sectionIndex}
                        total={tree.sections.length}
                        disabled={!!pendingNodes[section.id]}
                        onMoveUp={() => void handleReorder(section.id, "up")}
                        onMoveDown={() => void handleReorder(section.id, "down")}
                        onRename={() => startEdit(section)}
                        onDelete={() => setConfirmDeleteId(section.id)}
                      />
                    </div>
                  )}

                  {confirmDeleteId === section.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3"
                    >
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
                </div>
              }
            >
              <div className="space-y-3 pt-3">
                {section.lessons.length === 0 ? (
                  <p className="pl-5 text-sm text-muted-foreground">
                    No lessons yet — add a lesson to hold a video.
                  </p>
                ) : (
                  <ul className="space-y-2 border-l border-border pl-5">
                    {section.lessons.map((lesson, lessonIndex) => (
                      <li
                        key={lesson.id}
                        className="space-y-2 rounded-lg border border-border bg-card p-3 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {editing?.id === lesson.id ? (
                            <form
                              onSubmit={submitRename}
                              onBlur={handleRenameFormBlur}
                              className="flex min-w-0 flex-1 items-center gap-2"
                            >
                              <Input
                                aria-label={`Rename lesson ${lesson.title}`}
                                value={editing.title}
                                onChange={(e) => setEditing({ id: lesson.id, title: e.target.value })}
                                autoFocus={isDraftId(editing.id)}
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
                                onClick={() => {
                                  discardDraftIfAny();
                                  setEditing(null);
                                }}
                              >
                                Cancel
                              </Button>
                            </form>
                          ) : (
                            <>
                              <div className="flex min-w-0 flex-wrap items-center gap-2">
                                <span className="min-w-0 break-words text-sm">{lesson.title}</span>
                                {formatLessonDuration(lesson.durationSeconds) && (
                                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                    {formatLessonDuration(lesson.durationSeconds)}
                                  </span>
                                )}
                                {!lesson.published && <Badge intent="accent">ฉบับร่าง</Badge>}
                              </div>
                              <LessonActions
                                courseId={courseId}
                                lessonId={lesson.id}
                                title={lesson.title}
                                index={lessonIndex}
                                total={section.lessons.length}
                                published={lesson.published}
                                disabled={!!pendingNodes[lesson.id]}
                                editChaptersEnabled={
                                  lesson.bunnyVideoId !== null && lesson.bunnyStatus === "finished"
                                }
                                onMoveUp={() => void handleReorder(lesson.id, "up")}
                                onMoveDown={() => void handleReorder(lesson.id, "down")}
                                onTogglePublish={() => void handleToggleLessonPublish(lesson)}
                                onRename={() => startEdit(lesson)}
                                onDelete={() => setConfirmDeleteId(lesson.id)}
                              />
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

                        <UploadBlock
                          lesson={lesson}
                          upload={uploads[lesson.id]}
                          onFile={(file) => void handleVideoFile(lesson, file)}
                        />
                      </li>
                    ))}
                  </ul>
                )}

                <div className="pl-5">
                  <AddRowButton
                    label={addLessonRowLabel(section.title)}
                    disabled={!!pendingNodes[section.id] || addRowDisabled}
                    onClick={() => handleAddLessonRow(section.id)}
                  />
                </div>
              </div>
            </SectionCollapse>
          ))}
        </div>
      )}

      <AddRowButton
        label={addSectionRowLabel()}
        disabled={addRowDisabled}
        onClick={handleAddSectionRow}
      />
    </div>
  );
}
