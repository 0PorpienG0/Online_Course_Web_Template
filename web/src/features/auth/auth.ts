// Guards against this server-only module (Prisma adapter + BETTER_AUTH_SECRET)
// being imported from a Client Component — turns an accidental import into a
// build error instead of a silent secret/adapter leak into the browser bundle.
import "server-only";

// Minimal initializer (no built-in Kysely fallback adapter). We bring our own
// Prisma adapter, and `better-auth`'s default entry statically bundles the
// Kysely adapter, whose transitive kysely@0.29.2 has a broken `dist/index.js`
// export surface that breaks `next build`. Minimal mode sidesteps it entirely.
import { betterAuth } from "better-auth/minimal";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";
import { createAuthMiddleware, APIError } from "better-auth/api";

import { prisma } from "@/shared/db/client";

// B1 — Better Auth on Prisma/Postgres: email + password signup / login / logout.
// Password reset is deferred to Phase 3/4 (no mailer in Phase 1), so email
// verification is off. Secret + base URL come from BETTER_AUTH_SECRET /
// BETTER_AUTH_URL (see .env.example).
//
// B2 — single active session (REMOVED). The old `session.create.after` hook
// force-deleted a user's other session rows on every new login, kicking a
// second device within ~1 heartbeat. That device lock is gone: concurrency is
// now enforced at the playback layer via the per-user `PlaybackLease`
// concurrency-cap-of-1 (see lease-core.ts) — a second device gets `taken_over`
// on mint/heartbeat instead of having its login session revoked. Logins are no
// longer force-revoked across devices; a taken-over device keeps a valid
// session. `sessionGuard` is unchanged and still 401s a genuinely
// missing/expired/revoked session on its own.
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    // Closed app: accounts are provisioned only by admins via
    // `auth.api.createUser` (admin plugin, below). `disableSignUp` 403s the
    // public `/sign-up/email` route server-side (defense in depth alongside
    // the UI removal in auth-form.tsx) without touching admin provisioning.
    disableSignUp: true,
  },
  // admin plugin — enables server-side `auth.api.createUser` for admin-direct
  // account provisioning (register students without a self-serve signup flow).
  // `defaultRole`/`adminRoles` mirror our existing `Role` enum; the plugin adds
  // `banned`/`banReason`/`banExpires` to `user` (see schema.prisma) and now
  // reads `banned` on every sign-in — a login-path migration, not additive-only
  // in behavior, even though the DB columns themselves are additive.
  // Must come before `nextCookies()`, which keeps Better Auth's Set-Cookie
  // headers flowing through Next server actions / route handlers and must stay
  // last in the plugin chain.
  plugins: [
    admin({ defaultRole: "student", adminRoles: ["admin"] }),
    nextCookies(),
  ],
  // D3 — mustChangePassword additionalField. input:false blocks clients from
  // setting it themselves via signup/update; only admin-direct provisioning
  // (server-side, ST-3) and the hooks.after clear below ever write it.
  user: {
    additionalFields: {
      mustChangePassword: { type: "boolean", input: false },
    },
  },
  // D5 — self-service password change clears the forced flag. Runs for every
  // auth request (global matcher); guarded to /change-password + a
  // non-APIError result so a failed attempt (wrong current password, etc.)
  // never clears it. Unspoofable: reads the userId off the session Better
  // Auth already resolved for this request, not anything client-supplied.
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/change-password") return;
      if (ctx.context.returned instanceof APIError) return;
      const userId = ctx.context.session?.user?.id;
      if (!userId) return;
      await prisma.user.update({ where: { id: userId }, data: { mustChangePassword: false } });
    }),
  },
});

export type Auth = typeof auth;
