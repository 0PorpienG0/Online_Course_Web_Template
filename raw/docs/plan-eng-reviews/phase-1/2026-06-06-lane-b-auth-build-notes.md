---
Source: Lane B implementation session — Claude Code (executing-plans on PHASE1-BUILD.md, TDD: tests before implementation)
Collected: 2026-06-06
Published: 2026-06-06
---

# Phase 1 Lane B — Auth & Session Build Notes

Record of building Lane B (B1–B4) from `PHASE1-BUILD.md`, test-first. Built on the `features/auth`
branch off `main`. Committed as `feat(web): build Phase 1 Lane B auth (Better Auth + single-session
+ guard)` (`534e65c`) and `feat(web): add /login test panel + shared Input` (`5b83f72`), pushed to
`origin/features/auth`. PR not yet opened (the `gh` CLI is not installed on the build machine).

## What shipped (all verified)

- **B4 — Unit tests first (★★★).** Two pure suites written red (failing on missing modules) before
  any implementation, then driven green: `sessionsToRevoke` (single-session rule, 5 cases) and
  `validateSession` (sessionGuard 401 policy: no token / revoked-deleted / expired / boundary /
  valid, 5 cases). 13 unit tests total with the existing `cn` smoke test.
- **B1 — Better Auth email+password** on Prisma/Postgres. `auth.ts` (the instance), a catch-all
  route handler at `app/api/auth/[...all]/route.ts` (`toNextJsHandler`), and a browser client
  (`client.ts`, `createAuthClient` from `better-auth/react`). Email verification off (no mailer in
  Phase 1; password reset stays deferred). `better-auth@1.6.14`.
- **B2 — Single active session.** `databaseHooks.session.create.after` loads the user's session
  rows, computes `sessionsToRevoke(rows, newToken)` (the pure rule), and `deleteMany`s the rest.
  Revoke == **delete** (the schema has no `revoked` flag). Default Better Auth has **no cookie
  cache**, so `getSession` hits the DB every call → a revoked (deleted) session 401s on its very
  next request, not after a delay.
- **B3 — sessionGuard.** Split in two: the pure, dependency-free `validateSession` primitive
  (`shared/auth/session-guard.ts`, the unit-tested 401 policy) and the cookie wrapper
  `sessionGuard()` (`features/auth/session-guard.server.ts`) that calls `auth.api.getSession`.
- A **`/login` test panel** (`features/auth/auth-form.tsx` + `app/login/page.tsx`) and a shared
  `shared/ui/Input` for clicking the flows in a browser, including the two-device boot.

## Technical realities discovered (reusable for every fork)

- **`better-auth`'s default entry breaks `next build`.** The default `betterAuth` import statically
  bundles the Kysely fallback adapter (`@better-auth/kysely-adapter`), which imports
  `DEFAULT_MIGRATION_TABLE` from `kysely`. The installed **`kysely@0.29.2` bundled `dist/index.js`
  does not export it at runtime** (the `.d.ts` declares it, but the JS bundle omits it — a
  packaging regression), so Turbopack fails with "Export DEFAULT_MIGRATION_TABLE doesn't exist".
  **Fix: import `betterAuth` from `better-auth/minimal`** — the official "bring-your-own-adapter,
  no Kysely" initializer. Same options type. We pass our own Prisma adapter, so the Kysely fallback
  is dead weight anyway. (Pinning kysely to 0.28.x would also work but is a more fragile transitive
  override.)
- **Prisma adapter** comes via `better-auth/adapters/prisma` → re-exports `@better-auth/prisma-adapter`.
  `prismaAdapter(prisma, { provider: "postgresql" })`. It accesses `prisma.user/session/account/
  verification` (camelCase delegates), which exist on the Prisma 7 generated client regardless of
  the schema's `@@map` to snake_case — so the hand-written-to-Better-Auth schema works as-is.
- **The session cookie is signed.** Better Auth sets `better-auth.session_token = <token>.<HMAC>`
  (HMAC keyed by `BETTER_AUTH_SECRET`); the DB stores only the bare `token`. So you cannot read the
  raw cookie and string-match the DB — you must let Better Auth verify+strip it via
  `auth.api.getSession`. This is why the cookie-bound `sessionGuard()` delegates to `getSession`,
  while the pure `validateSession` (which takes an already-resolved token + a store) is the
  separately-tested policy. Lane C's heartbeat, holding a session row, can reuse `validateSession`.
- **`server-only` guard.** `auth.ts` and `session-guard.server.ts` import `"server-only"` so an
  accidental import from a Client Component becomes a build error instead of leaking the Prisma
  adapter + `BETTER_AUTH_SECRET` into the browser bundle. The `server-only` package was **not
  pre-installed** (`npm i server-only` added it). `client.ts` (the react client) is the only
  client-safe auth module.
- **Better Auth request guards (seen while testing with curl).** State-changing endpoints reject
  non-browser callers: `POST /sign-out` returns **415** without `Content-Type: application/json`
  and **403 `MISSING_OR_NULL_ORIGIN`** without an `Origin` header matching the trusted origin
  (`BETTER_AUTH_URL`). Browsers send both automatically; these are CSRF/content-type protections
  working, not bugs.
- **Env contract.** `web/.env` had only `DATABASE_URL`; Better Auth warned "using the default
  secret" / "base URL could not be determined" at build. Added a generated `BETTER_AUTH_SECRET`
  (32 random bytes, base64) and `BETTER_AUTH_URL=http://localhost:3000` to the gitignored `.env`.
  Server-enforced password minimum is Better Auth's default (8).

## Architecture decision: shared vs features layering (corrected in-flow)

The first draft put the whole auth stack in `shared/auth/`. That was wrong and was corrected against
CONTEXT §4 / the template-architecture article:

- **`shared/auth/`** holds only the dependency-free guard primitive (`session-guard.ts` →
  `validateSession`). It's the reusable "auth guard," imported by player + heartbeat later.
- **`features/auth/`** owns everything that touches the Better Auth instance: `auth.ts`,
  `single-session.ts`, the `sessionGuard()` cookie wrapper, and `client.ts`.

This respects the dependency direction **`features → shared`, never `shared → features`**. Putting
the Better Auth instance in `shared` (so the guard could import it) would have inverted that; the
fix is to keep the instance in the feature and the *pure* policy in shared.

## Verification

- `vitest` 13/13, `tsc --noEmit` clean, `eslint` clean, `next build` green (routes: `/`,
  `/login`, `/api/auth/[...all]`).
- **Live against Supabase** (driving the real `/api/auth/*` endpoints with two cookie jars =
  two devices): signup → get-session → second-device login → **first device's get-session returns
  `null`** (single-session revocation) → logout → get-session `null`. DB check confirmed the test
  user ended with **0 sessions**; test user deleted (cascade) afterward.
- The **`npx @better-auth/cli generate` reconciliation** flagged in the Lane A notes was **not
  run** (interactive; would touch `schema.prisma`). The live round-trip is stronger evidence — it
  wrote and read `user`/`account`/`session` with the real Better Auth field names, empirically
  proving the hand-written schema matches the installed version's shape.

## Carry-forward for downstream lanes

- **`sessionGuard` + `validateSession` have no runtime caller yet** — they are the seam Lane C
  (player route + heartbeat) consumes. When Lane C lands, route the heartbeat through the pure
  `validateSession` so the *unit-tested* 401 policy is the one shipping (not a parallel ad-hoc
  check). The cookie wrapper `sessionGuard()` is the entry gate for the player route.
- **Single-session hook is a non-atomic read-then-delete** (`findMany` → `sessionsToRevoke` →
  `deleteMany`). Two near-simultaneous logins by the *same* user could interleave and delete each
  other's fresh row (forced re-login). Benign in the single-device threat model and fails safe
  (fewer sessions, never more); left as-is to keep the unit-tested pure rule.
- **No automated test for the hook wiring or the cookie wrapper** — only the pure functions are
  unit-tested. The glue was validated by the manual live run; real regression coverage is the
  deferred P3 Playwright E2E (second-device boot is one of the six demo flows).
- **Login UI is a throwaway test panel**, not the polished login — that lands with Lane E
  (marketing) / the player integration.
