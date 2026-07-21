"use client";

// T7 — user-first admin revoke UI. Find a student (staff-gated search), pick
// one, see their owner-scoped enrolled courses (admin=all, teacher=owned via
// listEnrollmentsForUserAction), and revoke access per course. The revoke
// action is the real authorization boundary — this is only the surface.
//
// ST-4 (D2 + D7): the selected-student block also offers a "Reset password"
// action (resetStudentPasswordAction — admin-only; teachers get the mapped
// admin_only copy). On success it shows the new temp password via the
// shared, robust CopyButton (F4) plus a ready-to-paste invite message
// (buildInviteText). Password/invite chip styling mirrors register-form.tsx's
// success block — same feature, same look, wherever it appears.
//
// Redesign (Thai-first, frozen glossary ADMIN_COPY.pages.revoke): per
// DESIGN.md's screen-hierarchy rule, the enrolled-course list is this page's
// "main event" — the thing an admin actually came here to act on — so it is
// the one Card. Finding the student is a means to an end (plain fields, like
// enroll-form's quiet cap-hours/duration fields), and the selected-student
// identity + reset-password block is a supporting fact, also plain. Zero-
// result search (DESIGN.md must-fix gap 4) now renders the shared EmptyState
// instead of nothing, mirroring enroll-form's hasSearched pattern; "no
// courses to revoke" gets the same warm empty treatment. All user-facing
// counts/dates render via tabular-nums, never baked into a Thai copy string.
//
// Date-locale note: this file intentionally does NOT use th-TH for
// expiresAt (unlike the th-TH number formatting used for THB elsewhere) —
// th-TH renders the Buddhist era (2568 for 2025), a product decision nobody
// has taken. Mirrors account-summary.tsx's DATE_LOCALE ("en-GB") rationale;
// see that file for the full note. Revisit both together if the app ever
// grows a real i18n layer.

import { useState } from "react";
import { SearchX, CheckCircle2 } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { CopyButton } from "@/shared/ui/copy-button";
import { Card, CardHeader, CardTitle, CardAction, CardContent } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { Badge } from "@/shared/ui/badge";
import { searchStudentsAction } from "@/features/admin/search-students";
import { listEnrollmentsForUserAction } from "@/features/admin/list-enrollments";
import { revokeEnrollmentAction } from "@/features/admin/revoke";
import { resetStudentPasswordAction } from "@/features/admin/reset-password";
import { buildInviteText } from "@/features/admin/invite-text";
import type { UserOption, EnrolledCourseRow } from "@/features/admin/types";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";
import { authzReasonCopy } from "./authz-reason-copy";

const COPY = ADMIN_COPY.pages.revoke;
const COMMON = ADMIN_COPY.common;

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  ...COPY.reasons,
};

// Dates render server-independent, at the moment the admin views this page —
// pinned to en-GB rather than th-TH, matching account-summary.tsx's
// DATE_LOCALE (th-TH's Buddhist-era year is an undecided product call).
const DATE_LOCALE = "en-GB";

export function RevokeForm() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const [selectedUser, setSelectedUser] = useState<UserOption | null>(null);
  const [courses, setCourses] = useState<EnrolledCourseRow[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(false);

  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetTempPassword, setResetTempPassword] = useState<string | null>(null);

  async function runSearch() {
    setSearching(true);
    const found = await searchStudentsAction(query);
    setResults(found);
    setHasSearched(true);
    setSearching(false);
  }

  async function selectUser(user: UserOption) {
    setSelectedUser(user);
    setCourses([]);
    setError(null);
    setStatusMessage(null);
    setResetError(null);
    setResetTempPassword(null);
    setLoadingCourses(true);
    const found = await listEnrollmentsForUserAction(user.id);
    setCourses(found);
    setLoadingCourses(false);
  }

  async function handleResetPassword() {
    if (!selectedUser) return;
    setResetBusy(true);
    setResetError(null);
    const res = await resetStudentPasswordAction({ targetUserId: selectedUser.id });
    setResetBusy(false);
    if (res.ok) {
      setResetTempPassword(res.tempPassword);
    } else {
      setResetError(REASON_COPY[res.reason] ?? "Something went wrong.");
    }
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
      setStatusMessage(
        `${COPY.revokedMessagePrefix}${course.courseTitle}${COPY.revokedMessageSuffix}`,
      );
    } else {
      setError(REASON_COPY[res.reason] ?? "Something went wrong.");
    }
  }

  const loginUrl =
    typeof window !== "undefined" ? `${window.location.origin}/login` : "/login";

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <label htmlFor="user-search" className="text-sm font-medium">
          {COPY.findStudentLabel}
        </label>
        <div className="flex gap-2">
          <Input
            id="user-search"
            placeholder={COMMON.searchPlaceholder}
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
            {searching ? COMMON.searching : COMMON.searchButton}
          </Button>
        </div>
        {results.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {results.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  onClick={() => void selectUser(u)}
                  className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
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
        {hasSearched && results.length === 0 && (
          <EmptyState
            icon={SearchX}
            title={COMMON.noResults.title}
            description={COMMON.noResults.description}
          />
        )}
      </div>

      {selectedUser && (
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">{selectedUser.name}</p>
              <p className="text-sm text-muted-foreground">{selectedUser.email}</p>
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleResetPassword()}
                disabled={resetBusy}
              >
                {resetBusy ? COMMON.resettingPassword : COMMON.resetPasswordLabel}
              </Button>
              {resetTempPassword && (
                <div className="space-y-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="rounded-lg border border-border bg-muted px-4 py-2.5 font-mono text-base tracking-wide select-all">
                      {resetTempPassword}
                    </code>
                    <CopyButton
                      value={resetTempPassword}
                      label={COMMON.copyLabel}
                      aria-label={COMMON.copyPasswordAria}
                    />
                  </div>
                  <p className="text-sm font-medium">{COMMON.inviteMessageLabel}</p>
                  <p className="rounded-lg border border-border bg-muted px-3 py-2 text-muted-foreground">
                    {buildInviteText({
                      loginUrl,
                      email: selectedUser.email,
                      tempPassword: resetTempPassword,
                    })}
                  </p>
                  <CopyButton
                    value={buildInviteText({
                      loginUrl,
                      email: selectedUser.email,
                      tempPassword: resetTempPassword,
                    })}
                    label={COMMON.copyInviteLabel}
                  />
                </div>
              )}
              {resetError && (
                <p role="alert" className="text-sm text-destructive">
                  {resetError}
                </p>
              )}
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{ADMIN_COPY.inventory.courses}</CardTitle>
              {!loadingCourses && courses.length > 0 && (
                <CardAction>
                  <Badge intent="neutral" className="tabular-nums">
                    {courses.length}
                  </Badge>
                </CardAction>
              )}
            </CardHeader>
            <CardContent>
              {loadingCourses && (
                <p className="text-sm text-muted-foreground">{COPY.loadingCourses}</p>
              )}

              {!loadingCourses && courses.length === 0 && (
                <EmptyState
                  icon={CheckCircle2}
                  title={COPY.noCoursesToRevoke}
                  description={COPY.noCoursesToRevokeDescription}
                />
              )}

              {!loadingCourses && courses.length > 0 && (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {courses.map((c) => (
                    <li
                      key={c.courseId}
                      className="flex min-h-11 items-center justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0 text-sm">
                        <span className="block truncate font-medium">{c.courseTitle}</span>
                        {c.expiresAt && (
                          <span className="text-xs text-muted-foreground">
                            {COPY.expiresPrefix}{" "}
                            <span className="tabular-nums">
                              {c.expiresAt.toLocaleDateString(DATE_LOCALE)}
                            </span>
                          </span>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleRevoke(c)}
                        disabled={busyCourseId === c.courseId}
                      >
                        {busyCourseId === c.courseId ? COPY.revoking : COPY.revokeButton}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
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
