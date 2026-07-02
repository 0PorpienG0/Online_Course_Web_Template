"use client";

// T9 — /account change-password UI. This is change-password-WHILE-LOGGED-IN
// (current + new), not forgot-password/email-link. Calls Better Auth's
// changePassword with revokeOtherSessions: false (CQ2) — concurrency is
// handled elsewhere by the playback lease, so this must not kick the user's
// other devices.

import { useState } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { changePassword } from "@/features/auth/client";

export function ChangePasswordForm() {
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
    } else {
      setSuccess(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }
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
