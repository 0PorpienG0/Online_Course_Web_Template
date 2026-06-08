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

import { prisma } from "@/shared/db/client";

import { sessionsToRevoke } from "./single-session";

// B1 — Better Auth on Prisma/Postgres: email + password signup / login / logout.
// Password reset is deferred to Phase 3/4 (no mailer in Phase 1), so email
// verification is off. Secret + base URL come from BETTER_AUTH_SECRET /
// BETTER_AUTH_URL (see .env.example).
//
// B2 — single active session. The `session.create.after` hook deletes the
// user's other session rows the moment a new one is created, so a second device
// is revoked within ~1 heartbeat. The schema has no `revoked` flag (see
// single-session.ts), so revoke == delete; sessionGuard then 401s the dead row.
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  databaseHooks: {
    session: {
      create: {
        after: async (session) => {
          const rows = await prisma.session.findMany({
            where: { userId: session.userId },
            select: { id: true, token: true },
          });
          const revoke = sessionsToRevoke(rows, session.token);
          if (revoke.length > 0) {
            await prisma.session.deleteMany({ where: { id: { in: revoke } } });
          }
        },
      },
    },
  },
  // Keeps Better Auth's Set-Cookie headers flowing through Next server actions /
  // route handlers. Must be last in the plugin chain.
  plugins: [nextCookies()],
});

export type Auth = typeof auth;
