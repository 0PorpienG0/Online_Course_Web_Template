"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { AuthCard } from "@/features/auth/auth-card";
import { signIn, signOut, useSession } from "@/features/auth/client";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

// Sign-in card. This is a fully-closed app: accounts are provisioned only by
// admins (auth.api.createUser), so there is no public sign-up flow — server
// side, `disableSignUp` in auth.ts backs this up. On success it always
// redirects to "/" — no returnTo/deep-link-back requirement, so every
// successful sign-in lands on the dashboard. Single active session is
// enforced server-side (B2): signing in here silently boots any other device.
//
// Thai beachhead — this card is the app's first fully-translated surface.
// better-auth's client returns raw English error strings (e.g. "Invalid
// email or password"); Security Tone (DESIGN.md) requires calm, non-alarmist
// copy and the product is Thai-first, so the server's English is never
// rendered directly — `mapSignInError` maps the known invalid-credentials
// code to a specific Thai message and everything else to one generic
// fallback (no error-detail leakage either way).
function mapSignInError(error: { code?: string; message?: string } | null | undefined): string {
  if (error?.code === "INVALID_EMAIL_OR_PASSWORD") {
    return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
  }
  return "เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง";
}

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
      setError(mapSignInError(res.error));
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
      <AuthCard className="max-w-lg">
        <div className="space-y-1.5">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">
            คุณเข้าสู่ระบบอยู่แล้ว
          </h1>
          <p className="text-sm text-muted-foreground break-words">
            {session.user.name} ({session.user.email})
          </p>
        </div>
        <Button className="w-full" onClick={() => router.push("/")}>
          ไปหน้าหลัก
        </Button>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={busy}
          className="w-full text-center text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
        >
          ออกจากระบบ
        </button>
      </AuthCard>
    );
  }

  return (
    <AuthCard className="max-w-lg">
      <div className="space-y-1.5">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">
          เข้าสู่ระบบ
        </h1>
        <p className="text-sm text-muted-foreground">
          ยินดีต้อนรับกลับ กรอกข้อมูลของคุณเพื่อเข้าเรียน
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="auth-email" className="text-sm font-medium">
            อีเมล
          </label>
          <Input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="auth-password" className="text-sm font-medium">
            รหัสผ่าน
          </label>
          <Input
            id="auth-password"
            type="password"
            placeholder="อย่างน้อย 8 ตัวอักษร"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
          />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
        </Button>
      </form>

      {error && (
        <p className="text-center text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </AuthCard>
  );
}
