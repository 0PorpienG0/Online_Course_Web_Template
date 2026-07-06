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
// course-delete-section.tsx). Only one action runs at a time (`pending`) —
// simpler than per-node busy tracking, and fine for a low-frequency admin
// authoring surface.

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  createSectionAction,
  createLessonAction,
  renameNodeAction,
  deleteNodeAction,
  reorderNodeAction,
} from "@/features/admin/content-nodes";
import type { AdminCourseTree } from "@/features/admin/content-node-core";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  not_staff: "You don’t have permission to manage course content.",
  not_owner: "You can only manage courses you teach.",
  invalid_input: "Enter a title before saving.",
  not_found: "That item no longer exists — refresh and try again.",
  invalid_parent: "That section no longer exists — refresh and try again.",
};

function reasonText(reason: string): string {
  return REASON_COPY[reason] ?? "Something went wrong.";
}

interface EditTarget {
  id: string;
  title: string;
}

export function CourseTreeEditor({
  courseId,
  tree,
}: {
  courseId: string;
  tree: AdminCourseTree;
}) {
  const router = useRouter();
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [lessonDrafts, setLessonDrafts] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAddSection(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await createSectionAction({ courseId, title: newSectionTitle });
      if (res.ok) {
        setNewSectionTitle("");
        router.refresh();
      } else {
        setError(reasonText(res.reason));
      }
    } catch {
      setError("Something went wrong. Refresh and try again.");
    } finally {
      setPending(false);
    }
  }

  async function handleAddLesson(e: React.FormEvent, sectionId: string) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await createLessonAction({ sectionId, title: lessonDrafts[sectionId] ?? "" });
      if (res.ok) {
        setLessonDrafts((prev) => ({ ...prev, [sectionId]: "" }));
        router.refresh();
      } else {
        setError(reasonText(res.reason));
      }
    } catch {
      setError("Something went wrong. Refresh and try again.");
    } finally {
      setPending(false);
    }
  }

  function startEdit(node: { id: string; title: string }) {
    setError(null);
    setEditing({ id: node.id, title: node.title });
  }

  async function submitRename(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setPending(true);
    setError(null);
    try {
      const res = await renameNodeAction({ nodeId: editing.id, title: editing.title });
      if (res.ok) {
        setEditing(null);
        router.refresh();
      } else {
        setError(reasonText(res.reason));
      }
    } catch {
      setError("Something went wrong. Refresh and try again.");
    } finally {
      setPending(false);
    }
  }

  async function handleDelete(nodeId: string) {
    setPending(true);
    setError(null);
    try {
      const res = await deleteNodeAction({ nodeId });
      setConfirmDeleteId(null);
      if (res.ok) {
        router.refresh();
      } else {
        setError(reasonText(res.reason));
      }
    } catch {
      setError("Something went wrong. Refresh and try again.");
    } finally {
      setPending(false);
    }
  }

  async function handleReorder(nodeId: string, direction: "up" | "down") {
    setPending(true);
    setError(null);
    try {
      const res = await reorderNodeAction({ nodeId, direction });
      if (res.ok) {
        router.refresh();
      } else {
        setError(reasonText(res.reason));
      }
    } catch {
      setError("Something went wrong. Refresh and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Course content</h2>
        <p className="text-sm text-muted-foreground">
          Organize sections and lessons. Deleting a section also deletes its lessons.
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {tree.sections.length === 0 ? (
        <p className="text-sm text-muted-foreground">No sections yet.</p>
      ) : (
        <ul className="space-y-4">
          {tree.sections.map((section, sectionIndex) => (
            <li key={section.id} className="space-y-3 rounded-xl border border-border p-4">
              <div className="flex items-center justify-between gap-2">
                {editing?.id === section.id ? (
                  <form onSubmit={submitRename} className="flex flex-1 items-center gap-2">
                    <Input
                      aria-label={`Rename section ${section.title}`}
                      value={editing.title}
                      onChange={(e) => setEditing({ id: section.id, title: e.target.value })}
                    />
                    <Button type="submit" size="sm" disabled={pending || editing.title.trim() === ""}>
                      Save
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <>
                    <h3 className="font-medium">{section.title}</h3>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Move section ${section.title} up`}
                        disabled={pending || sectionIndex === 0}
                        onClick={() => void handleReorder(section.id, "up")}
                      >
                        ↑
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Move section ${section.title} down`}
                        disabled={pending || sectionIndex === tree.sections.length - 1}
                        onClick={() => void handleReorder(section.id, "down")}
                      >
                        ↓
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Rename section ${section.title}`}
                        disabled={pending}
                        onClick={() => startEdit(section)}
                      >
                        Rename
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        aria-label={`Delete section ${section.title}`}
                        disabled={pending}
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
                      disabled={pending}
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
                <p className="pl-4 text-sm text-muted-foreground">No lessons yet.</p>
              ) : (
                <ul className="space-y-2 pl-4">
                  {section.lessons.map((lesson, lessonIndex) => (
                    <li
                      key={lesson.id}
                      className="space-y-2 rounded-lg border border-border/60 px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        {editing?.id === lesson.id ? (
                          <form onSubmit={submitRename} className="flex flex-1 items-center gap-2">
                            <Input
                              aria-label={`Rename lesson ${lesson.title}`}
                              value={editing.title}
                              onChange={(e) => setEditing({ id: lesson.id, title: e.target.value })}
                            />
                            <Button
                              type="submit"
                              size="sm"
                              disabled={pending || editing.title.trim() === ""}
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
                            <span className="text-sm">{lesson.title}</span>
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon-sm"
                                aria-label={`Move lesson ${lesson.title} up`}
                                disabled={pending || lessonIndex === 0}
                                onClick={() => void handleReorder(lesson.id, "up")}
                              >
                                ↑
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon-sm"
                                aria-label={`Move lesson ${lesson.title} down`}
                                disabled={pending || lessonIndex === section.lessons.length - 1}
                                onClick={() => void handleReorder(lesson.id, "down")}
                              >
                                ↓
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={`Rename lesson ${lesson.title}`}
                                disabled={pending}
                                onClick={() => startEdit(lesson)}
                              >
                                Rename
                              </Button>
                              <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                aria-label={`Delete lesson ${lesson.title}`}
                                disabled={pending}
                                onClick={() => setConfirmDeleteId(lesson.id)}
                              >
                                Delete
                              </Button>
                            </div>
                          </>
                        )}
                      </div>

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
                              disabled={pending}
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
                  disabled={pending || (lessonDrafts[section.id] ?? "").trim() === ""}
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
        <Button type="submit" disabled={pending || newSectionTitle.trim() === ""}>
          Add section
        </Button>
      </form>
    </div>
  );
}
