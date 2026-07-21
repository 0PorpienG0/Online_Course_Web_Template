"use client";

// T5 — admin register UI. Creates a brand-new student account via the
// already-built registerStudentAction (T4): the real authorization boundary
// lives there (and in register-core.ts) — this is only the surface.
//
// ST-4 (D1 + D2 + D7): on success the temp password is shown exactly once
// (never persisted here) via the shared, robust CopyButton (F4), alongside a
// ready-to-paste invite message (buildInviteText), a "Regenerate password"
// action (resetStudentPasswordAction) that swaps the displayed password in
// place, and an inline "enroll into a course" step (enrollStudentsAction) so
// an admin can provision a student end-to-end without leaving this page. The
// name/email fields then clear so the admin can register another student
// while the success block stays visible — the created userId/email/password
// are snapshotted into their own state so they survive that clear.
//
// Redesign: the success block is DESIGN.md's "loudest" element on this
// screen once a student exists (screen-hierarchy rule) — it now lives in the
// shared `Card` primitive instead of a bare div, and the temp-password chip
// reads as a first-class secret (larger, mono, generous padding) rather than
// an afterthought. The register form above it stays a plain form flow, per
// the pilot: form controls are secondary to the result they produce. Thai
// copy comes from the frozen `ADMIN_COPY` glossary — no ad-hoc strings.

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { CopyButton } from "@/shared/ui/copy-button";
import { Card, CardContent } from "@/shared/ui/card";
import { registerStudentAction } from "@/features/admin/register";
import type { RegisterResult } from "@/features/admin/register-core";
import { resetStudentPasswordAction } from "@/features/admin/reset-password";
import { enrollStudentsAction } from "@/features/admin/enroll";
import { buildInviteText } from "@/features/admin/invite-text";
import type { CourseOption } from "@/features/admin/types";
import { ADMIN_COPY } from "@/features/admin/dashboard/admin-copy";
import { authzReasonCopy } from "./authz-reason-copy";

const COPY = ADMIN_COPY.pages.register;
const COMMON = ADMIN_COPY.common;

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  ...COPY.reasons,
  // enrollStudentsAction (the inline "enroll after register" step below) can
  // also refuse with not_owner — registerStudentAction itself never produces
  // it (register is unconditionally ok for teachers, see capabilities.ts).
  // Reuse the enroll page's own approved copy for that one case rather than
  // inventing new text or falling back to the generic message.
  not_owner: ADMIN_COPY.pages.enroll.reasons.not_owner,
};

export function RegisterForm({ courses }: { courses: CourseOption[] }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RegisterResult | null>(null);

  // Success-block state — snapshotted separately from `result` because the
  // name/email inputs clear on success, and tempPassword can be replaced
  // in-place by Regenerate without touching `result.tempPassword`.
  const [createdEmail, setCreatedEmail] = useState("");
  const [tempPassword, setTempPassword] = useState("");

  const [regenBusy, setRegenBusy] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);

  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollMessage, setEnrollMessage] = useState<string | null>(null);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    const res = await registerStudentAction({ name, email });
    setBusy(false);
    setResult(res);
    if (res.ok) {
      setCreatedEmail(email);
      setTempPassword(res.tempPassword);
      setRegenError(null);
      setEnrollMessage(null);
      setEnrollError(null);
      setName("");
      setEmail("");
    }
  }

  async function handleRegenerate() {
    if (!result || !result.ok) return;
    setRegenBusy(true);
    setRegenError(null);
    const res = await resetStudentPasswordAction({ targetUserId: result.userId });
    setRegenBusy(false);
    if (res.ok) {
      setTempPassword(res.tempPassword);
    } else {
      setRegenError(REASON_COPY[res.reason] ?? "Something went wrong.");
    }
  }

  async function handleEnroll() {
    if (!result || !result.ok || courseId === "") return;
    setEnrollBusy(true);
    setEnrollMessage(null);
    setEnrollError(null);
    const res = await enrollStudentsAction({
      courseId,
      studentUserIds: [result.userId],
    });
    setEnrollBusy(false);
    if (!res.ok) {
      setEnrollError(REASON_COPY[res.reason] ?? "Something went wrong.");
      return;
    }
    if (res.enrolled.length > 0) {
      setEnrollMessage(COMMON.enrolledMessage);
    } else if (res.alreadyEnrolled.length > 0) {
      setEnrollMessage(COMMON.alreadyEnrolledMessage);
    } else {
      setEnrollError("Something went wrong.");
    }
  }

  const disabled = busy || name.trim() === "" || email.trim() === "";
  const loginUrl =
    typeof window !== "undefined" ? `${window.location.origin}/login` : "/login";
  const inviteText = buildInviteText({ loginUrl, email: createdEmail, tempPassword });

  return (
    <div className="space-y-8">
      <form onSubmit={handleRegister} className="space-y-6">
        <div className="space-y-1.5">
          <label htmlFor="name" className="text-sm font-medium">
            {COPY.nameLabel}
          </label>
          <Input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="email" className="text-sm font-medium">
            {COPY.emailLabel}
          </label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <Button type="submit" disabled={disabled}>
          {busy ? COPY.submitting : COPY.submitLabel}
        </Button>
      </form>

      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {REASON_COPY[result.reason] ?? "Something went wrong."}
        </p>
      )}

      {result && result.ok && (
        <Card role="status">
          <CardContent className="space-y-6 pt-6 text-sm">
            <div className="flex items-start gap-3">
              <CheckCircle2
                aria-hidden
                className="mt-0.5 size-5 shrink-0 text-success-ink"
              />
              <p className="font-medium text-foreground">{COPY.successIntro}</p>
            </div>

            <div className="space-y-2 border-t border-border pt-6">
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded-lg border border-border bg-muted px-4 py-2.5 font-mono text-base tracking-wide select-all">
                  {tempPassword}
                </code>
                <CopyButton
                  value={tempPassword}
                  label={COMMON.copyLabel}
                  aria-label={COMMON.copyPasswordAria}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleRegenerate()}
                  disabled={regenBusy}
                >
                  {regenBusy ? COMMON.resettingPassword : COMMON.resetPasswordLabel}
                </Button>
              </div>
              {regenError && (
                <p role="alert" className="text-sm text-destructive">
                  {regenError}
                </p>
              )}
            </div>

            <div className="space-y-2 border-t border-border pt-6">
              <p className="text-sm font-medium">{COMMON.inviteMessageLabel}</p>
              <p className="rounded-lg border border-border bg-muted px-3 py-2 text-muted-foreground">
                {inviteText}
              </p>
              <CopyButton value={inviteText} label={COMMON.copyInviteLabel} />
            </div>

            <div className="space-y-2 border-t border-border pt-6">
              <p className="text-sm font-medium">{COMMON.enrollIntoCourseLabel}</p>
              {courses.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {COMMON.noCoursesToEnroll}
                </p>
              ) : (
                <div className="flex items-center gap-2">
                  <select
                    aria-label={ADMIN_COPY.pages.enroll.courseLabel}
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value)}
                    className="flex h-10 pointer-coarse:h-11 w-full rounded-lg border border-input bg-background px-3 text-base sm:text-sm shadow-sm focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleEnroll()}
                    disabled={enrollBusy || courseId === ""}
                  >
                    {enrollBusy ? COMMON.enrolling : COMMON.enrollButton}
                  </Button>
                </div>
              )}
              {enrollMessage && <p>{enrollMessage}</p>}
              {enrollError && (
                <p role="alert" className="text-sm text-destructive">
                  {enrollError}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
