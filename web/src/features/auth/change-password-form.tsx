"use client";

// T9 — /account change-password UI. This is change-password-WHILE-LOGGED-IN
// (current + new), not forgot-password/email-link. Calls Better Auth's
// changePassword with revokeOtherSessions: false (CQ2) — concurrency is
// handled elsewhere by the playback lease, so this must not kick the user's
// other devices.
//
// D5 — also doubles as the forced /must-change-password form (redirectTo
// prop): a new===current guard stops a temp password being "changed" to
// itself, and on success with redirectTo set we push there instead of
// showing the inline "Password changed" status (the forced route wants to
// land the user back in the app, not leave them stranded on this page).

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { changePassword } from "@/features/auth/client";

export function ChangePasswordForm({ redirectTo }: { redirectTo?: string } = {}) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (newPassword !== confirmPassword) {
      setError("New passwords don’t match.");
      setSuccess(false);
      return;
    }

    if (newPassword === currentPassword) {
      setError("Your new password must be different from your current password.");
      setSuccess(false);
      return;
    }

    setBusy(true);
    setError(null);
    setSuccess(false);

    const res = await changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: false,
    });

    if (res.error) {
      setError(res.error.message ?? "Couldn’t change your password.");
      setBusy(false);
      return;
    }

    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");

    if (redirectTo) {
      router.refresh();
      router.push(redirectTo);
      return;
    }

    setSuccess(true);
    setBusy(false);
  }

  const disabled =
    busy ||
    currentPassword.trim() === "" ||
    newPassword.trim() === "" ||
    confirmPassword.trim() === "";

  return (
    <div className="space-y-8">
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="space-y-1.5">
          <label htmlFor="currentPassword" className="text-sm font-medium">
            Current password
          </label>
          <Input
            id="currentPassword"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="newPassword" className="text-sm font-medium">
            New password
          </label>
          <Input
            id="newPassword"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="confirmPassword" className="text-sm font-medium">
            Confirm new password
          </label>
          <Input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </div>

        <Button type="submit" disabled={disabled}>
          {busy ? "Changing…" : "Change password"}
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {success && <p role="status">Password changed.</p>}
    </div>
  );
}
