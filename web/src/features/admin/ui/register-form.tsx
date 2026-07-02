"use client";

// T5 — admin register UI. Creates a brand-new student account via the
// already-built registerStudentAction (T4): the real authorization boundary
// lives there (and in register-core.ts) — this is only the surface. On
// success the temp password is shown exactly once (never persisted here) with
// a copy-to-clipboard button; the fields then clear so the admin can register
// another student while the success block stays visible.

import { useState } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { registerStudentAction } from "@/features/admin/register";
import type { RegisterResult } from "@/features/admin/register-core";
import { authzReasonCopy } from "./authz-reason-copy";

const REASON_COPY: Record<string, string> = {
  ...authzReasonCopy,
  not_staff: "You don’t have permission to register students.",
  not_owner: "Admin only.",
  email_in_use: "That email is already registered.",
  invalid_input: "Enter a name and a valid email address.",
};

export function RegisterForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RegisterResult | null>(null);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    const res = await registerStudentAction({ name, email });
    setBusy(false);
    setResult(res);
    if (res.ok) {
      setName("");
      setEmail("");
    }
  }

  const disabled = busy || name.trim() === "" || email.trim() === "";

  return (
    <div className="space-y-8">
      <form onSubmit={handleRegister} className="space-y-6">
        <div className="space-y-1.5">
          <label htmlFor="name" className="text-sm font-medium">
            Name
          </label>
          <Input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="email" className="text-sm font-medium">
            Email
          </label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <Button type="submit" disabled={disabled}>
          {busy ? "Registering…" : "Register student"}
        </Button>
      </form>

      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {REASON_COPY[result.reason] ?? "Something went wrong."}
        </p>
      )}
      {result && result.ok && (
        <div role="status" className="space-y-2 text-sm">
          <p>Account created. Share this temporary password now — it won’t be shown again.</p>
          <div className="flex items-center gap-2">
            <code className="rounded-lg border border-border bg-muted px-3 py-1.5 text-sm">
              {result.tempPassword}
            </code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Copy password"
              onClick={() => void navigator.clipboard?.writeText(result.tempPassword)}
            >
              Copy
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
