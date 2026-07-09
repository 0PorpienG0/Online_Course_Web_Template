"use client";

// T7 — user-first admin revoke UI. Find a student (staff-gated search), pick
// one, see their owner-scoped enrolled courses (admin=all, teacher=owned via
// listEnrollmentsForUserAction), and revoke access per course. The revoke
// action is the real authorization boundary — this is only the surface.

import { useState } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { searchStudentsAction } from "@/features/admin/search-students";
import { listEnrollmentsForUserAction } from "@/features/admin/list-enrollments";
import { revokeEnrollmentAction } from "@/features/admin/revoke";
import type { UserOption, EnrolledCourseRow } from "@/features/admin/types";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  not_staff: "You don’t have permission to revoke access.",
  not_owner: "You can only revoke access to courses you teach.",
};

export function RevokeForm() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserOption[]>([]);
  const [searching, setSearching] = useState(false);

  const [selectedUser, setSelectedUser] = useState<UserOption | null>(null);
  const [courses, setCourses] = useState<EnrolledCourseRow[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(false);

  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function runSearch() {
    setSearching(true);
    const found = await searchStudentsAction(query);
    setResults(found);
    setSearching(false);
  }

  async function selectUser(user: UserOption) {
    setSelectedUser(user);
    setCourses([]);
    setError(null);
    setStatusMessage(null);
    setLoadingCourses(true);
    const found = await listEnrollmentsForUserAction(user.id);
    setCourses(found);
    setLoadingCourses(false);
  }

  async function handleRevoke(course: EnrolledCourseRow) {
    if (!selectedUser) return;
    setBusyCourseId(course.courseId);
    setError(null);
    setStatusMessage(null);
    const res = await revokeEnrollmentAction({
      courseId: course.courseId,
      studentUserId: selectedUser.id,
    });
    setBusyCourseId(null);
    if (res.ok) {
      setCourses((prev) => prev.filter((c) => c.courseId !== course.courseId));
      setStatusMessage(`Revoked access to ${course.courseTitle}.`);
    } else {
      setError(REASON_COPY[res.reason] ?? "Something went wrong.");
    }
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <label htmlFor="user-search" className="text-sm font-medium">
          Find a student
        </label>
        <div className="flex gap-2">
          <Input
            id="user-search"
            placeholder="Search by name or email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void runSearch();
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => void runSearch()}
            disabled={searching}
          >
            {searching ? "Searching…" : "Search"}
          </Button>
        </div>
        {results.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {results.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  onClick={() => void selectUser(u)}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                  aria-pressed={selectedUser?.id === u.id}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{u.name}</span>
                    <span className="block truncate text-muted-foreground">
                      {u.email}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selectedUser && (
        <div className="space-y-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{selectedUser.name}</p>
            <p className="text-sm text-muted-foreground">{selectedUser.email}</p>
          </div>

          {loadingCourses && (
            <p className="text-sm text-muted-foreground">Loading courses…</p>
          )}

          {!loadingCourses && courses.length === 0 && (
            <p className="text-sm text-muted-foreground">No courses to revoke.</p>
          )}

          {!loadingCourses && courses.length > 0 && (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {courses.map((c) => (
                <li
                  key={c.courseId}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <div className="text-sm">
                    <span className="font-medium">{c.courseTitle}</span>
                    {c.expiresAt && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        expires {c.expiresAt.toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleRevoke(c)}
                    disabled={busyCourseId === c.courseId}
                  >
                    {busyCourseId === c.courseId ? "Revoking…" : "Revoke"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {statusMessage && (
        <p role="status" className="text-sm">
          {statusMessage}
        </p>
      )}
    </div>
  );
}
