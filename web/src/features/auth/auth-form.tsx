"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { signIn, signUp, signOut, useSession } from "@/features/auth/client";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

// Sign-in / sign-up card. On success it redirects to `returnTo` (already
// sanitised to a same-origin path by the server, LE-2) so a gated page can bounce
// the user through login and back. Single active session is enforced server-side
// (B2): signing in here silently boots any other device.
type Mode = "sign-in" | "sign-up";

export function AuthForm({ returnTo = "/" }: { returnTo?: string }) {
  const router = useRouter();
  const { data: session, isPending, refetch } = useSession();
  const [mode, setMode] = useState<Mode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res =
      mode === "sign-in"
        ? await signIn.email({ email, password })
        : await signUp.email({ name, email, password });
    if (res.error) {
      setBusy(false);
      setError(res.error.message ?? res.error.statusText ?? "Something went wrong");
      return;
    }
    // Land the user where they were headed. Keep `busy` set through the
    // navigation so the button stays disabled until the new page takes over.
    router.push(returnTo);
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
        <Button className="w-full" onClick={() => router.push(returnTo)}>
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
        <h1 className="text-xl font-semibold tracking-tight">
          {mode === "sign-in" ? "Sign in" : "Create your account"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {mode === "sign-in"
            ? "Welcome back. Enter your details to continue."
            : "Sign up to start watching."}
        </p>
      </div>

      <div className="flex gap-1 rounded-lg bg-muted/50 p-1">
        {(["sign-in", "sign-up"] as const).map((m) => (
          <Button
            key={m}
            type="button"
            variant={mode === m ? "default" : "ghost"}
            className="flex-1"
            onClick={() => {
              setMode(m);
              setError(null);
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
          autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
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

      {error && (
        <p className="text-center text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
