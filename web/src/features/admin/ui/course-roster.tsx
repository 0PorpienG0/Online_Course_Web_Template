"use client";

// F3 — per-course student roster (admin course editor). Displays every
// enrolled student (the course's own teacher is already excluded upstream by
// listCourseRoster/course-roster-core.ts) with an inline Revoke button that
// reuses the existing revokeEnrollmentAction as-is — this component is only
// the display + optimistic-removal surface, mirroring RevokeForm's
// find/select/revoke row pattern. The cap/expiry extend-reset lever is
// DEFERRED (Q6 locked decision): display only + revoke.
//
// Receives its initial `students` as a prop rather than fetching itself —
// page composition (calling listCourseRosterAction and passing the result
// in) is a separate concern.

import { useState } from "react";

import { Button } from "@/shared/ui/button";
import { revokeEnrollmentAction } from "@/features/admin/revoke";
import type { CourseStudentRow } from "@/features/admin/types";
import { formatTotalDuration } from "@/features/player/outline-core";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  not_staff: "You don’t have permission to revoke access.",
  not_owner: "You can only revoke access to courses you teach.",
};

// formatTotalDuration renders null for non-positive durations (it never
// prints "0m" on its own). Here a zero used-seconds IS meaningful ("hasn't
// watched anything yet" is a real, expected state), so fall back to an
// explicit "0m" instead of letting null leak into the DOM. Mirrors
// watch-budget-summary.tsx's formatDurationOrZero.
function formatDurationOrZero(seconds: number): string {
  return formatTotalDuration(seconds) ?? "0m";
}

function formatExpiry(expiresAt: Date | null): string {
  return expiresAt === null ? "Lifetime" : expiresAt.toLocaleDateString();
}

function formatWatchTimeUsed(usedSeconds: number, capSeconds: number | null): string {
  const usedLabel = formatDurationOrZero(usedSeconds);
  return capSeconds === null
    ? `${usedLabel} / Uncapped`
    : `${usedLabel} / ${formatDurationOrZero(capSeconds)}`;
}

export interface CourseRosterProps {
  courseId: string;
  students: CourseStudentRow[];
}

export function CourseRoster({ courseId, students: initialStudents }: CourseRosterProps) {
  const [students, setStudents] = useState(initialStudents);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function handleRevoke(student: CourseStudentRow) {
    setBusyUserId(student.userId);
    setError(null);
    setStatusMessage(null);
    const res = await revokeEnrollmentAction({
      courseId,
      studentUserId: student.userId,
    });
    setBusyUserId(null);
    if (res.ok) {
      setStudents((prev) => prev.filter((s) => s.userId !== student.userId));
      setStatusMessage(`Revoked access for ${student.name}.`);
    } else {
      setError(REASON_COPY[res.reason] ?? "Something went wrong.");
    }
  }

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold">Students ({students.length})</h2>

      {students.length === 0 ? (
        <p className="text-sm text-muted-foreground">No students enrolled yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Email</th>
                <th className="px-3 py-2 font-medium">Enrolled</th>
                <th className="px-3 py-2 font-medium">Expiry</th>
                <th className="px-3 py-2 font-medium">Watch time used</th>
                <th className="px-3 py-2 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {students.map((s) => (
                <tr key={s.userId}>
                  <td className="min-w-0 px-3 py-2 font-medium">
                    <span className="block truncate">{s.name}</span>
                  </td>
                  <td className="min-w-0 px-3 py-2 text-muted-foreground">
                    <span className="block truncate">{s.email}</span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {s.enrolledAt.toLocaleDateString()}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{formatExpiry(s.expiresAt)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {formatWatchTimeUsed(s.watchSecondsUsed, s.watchCapSeconds)}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleRevoke(s)}
                      disabled={busyUserId === s.userId}
                    >
                      {busyUserId === s.userId ? "Revoking…" : "Revoke"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
