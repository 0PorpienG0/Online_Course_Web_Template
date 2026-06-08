"use client";

import { useState } from "react";

import { signIn, signUp, signOut, useSession } from "@/features/auth/client";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

// A throwaway-friendly test panel for Lane B auth (B1/B2). Sign up, sign in,
// sign out, and watch the live session. To see the single-session boot (B2):
// open this page in two browsers, sign in on both, then refresh the first — its
// session is gone because the second login revoked it.
type Mode = "sign-in" | "sign-up";

export function AuthForm() {
  const { data: session, isPending, refetch } = useSession();
  const [mode, setMode] = useState<Mode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    const res =
      mode === "sign-in"
        ? await signIn.email({ email, password })
        : await signUp.email({ name, email, password });
    setBusy(false);
    if (res.error) {
      setStatus(`❌ ${res.error.message ?? res.error.statusText ?? "Failed"}`);
    } else {
      setStatus(mode === "sign-in" ? "✅ Signed in" : "✅ Account created");
      setPassword("");
      refetch();
    }
  }

  async function handleSignOut() {
    setBusy(true);
    await signOut();
    setBusy(false);
    setStatus("👋 Signed out");
    refetch();
  }

  return (
    <div className="w-full max-w-sm space-y-6 rounded-xl border border-border bg-background p-6 shadow-sm">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">Auth test</h1>
        <p className="text-sm text-muted-foreground">
          Lane B — sign up / in / out and single-device sessions.
        </p>
      </div>

      {/* Live session state */}
      <div className="rounded-lg bg-muted/50 p-3 text-sm">
        {isPending ? (
          <span className="text-muted-foreground">Loading session…</span>
        ) : session ? (
          <div className="space-y-0.5">
            <div className="font-medium text-foreground">Signed in</div>
            <div className="text-muted-foreground">{session.user.name}</div>
            <div className="text-muted-foreground">{session.user.email}</div>
            <div className="truncate text-xs text-muted-foreground">
              session {session.session.id}
            </div>
          </div>
        ) : (
          <span className="text-muted-foreground">Not signed in</span>
        )}
      </div>

      {session ? (
        <Button
          variant="destructive"
          className="w-full"
          onClick={handleSignOut}
          disabled={busy}
        >
          Sign out
        </Button>
      ) : (
        <>
          <div className="flex gap-1 rounded-lg bg-muted/50 p-1">
            {(["sign-in", "sign-up"] as const).map((m) => (
              <Button
                key={m}
                type="button"
                variant={mode === m ? "default" : "ghost"}
                className="flex-1"
                onClick={() => {
                  setMode(m);
                  setStatus(null);
                }}
              >
                {m === "sign-in" ? "Sign in" : "Sign up"}
              </Button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === "sign-up" && (
              <Input
                placeholder="Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            )}
            <Input
              type="email"
              placeholder="Email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              type="password"
              placeholder="Password (min 8 chars)"
              autoComplete={
                mode === "sign-in" ? "current-password" : "new-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
            <Button type="submit" className="w-full" disabled={busy}>
              {busy
                ? "Working…"
                : mode === "sign-in"
                  ? "Sign in"
                  : "Create account"}
            </Button>
          </form>
        </>
      )}

      {status && (
        <p className="text-center text-sm text-muted-foreground">{status}</p>
      )}
    </div>
  );
}
