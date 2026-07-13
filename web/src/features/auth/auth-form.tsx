"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { signIn, signOut, useSession } from "@/features/auth/client";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

// Sign-in card. This is a fully-closed app: accounts are provisioned only by
// admins (auth.api.createUser), so there is no public sign-up flow — server
// side, `disableSignUp` in auth.ts backs this up. On success it always
// redirects to "/" — no returnTo/deep-link-back requirement, so every
// successful sign-in lands on the dashboard. Single active session is
// enforced server-side (B2): signing in here silently boots any other device.
export function AuthForm() {
  const router = useRouter();
  const { data: session, isPending, refetch } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await signIn.email({ email, password });
    if (res.error) {
      setBusy(false);
      setError(res.error.message ?? res.error.statusText ?? "Something went wrong");
      return;
    }
    // Land the user on the dashboard. Keep `busy` set through the
    // navigation so the button stays disabled until the new page takes over.
    router.push("/");
    router.refresh();
  }

  async function handleSignOut() {
    setBusy(true);
    await signOut();
    setBusy(false);
    refetch();
  }

  // Already signed in: offer a clean way forward rather than a sign-in form.
  if (!isPending && session) {
    return (
      <div className="w-full max-w-sm space-y-6 rounded-xl border border-border bg-background p-6 shadow-sm">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">
            You&apos;re signed in
          </h1>
          <p className="text-sm text-muted-foreground">
            as {session.user.name} ({session.user.email})
          </p>
        </div>
        <Button className="w-full" onClick={() => router.push("/")}>
          Continue
        </Button>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={busy}
          className="w-full text-center text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm space-y-6 rounded-xl border border-border bg-background p-6 shadow-sm">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
        <p className="text-sm text-muted-foreground">
          Welcome back. Enter your details to continue.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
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
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
        />
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Working…" : "Sign in"}
        </Button>
      </form>

      {error && (
        <p className="text-center text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
