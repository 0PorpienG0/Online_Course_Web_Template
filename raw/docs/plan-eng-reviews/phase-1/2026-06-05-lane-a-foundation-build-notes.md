---
Source: Lane A implementation session — Claude Code (executing-plans on PHASE1-BUILD.md)
Collected: 2026-06-05
Published: 2026-06-05
---

# Phase 1 Lane A — Foundation Build Notes

Record of building Lane A (A1–A4 + TH1) from `PHASE1-BUILD.md`. The app was scaffolded into a
`web/` subdirectory of the repo (it coexists with the wiki's `raw/`/`wiki/` dirs). Committed as
`feat(web): scaffold Phase 1 Lane A foundation` and pushed to `origin/main`.

## What shipped (all verified)

- **A1 — Scaffold.** Next.js **16.2.7** (App Router) + React **19.2.4** + TypeScript + Tailwind
  **v4** + shadcn/ui, in `web/`. Feature-folder tree created per CONTEXT §4:
  `src/features/{auth,player,video-protect,marketing,admin}` and `src/shared/{ui,db,auth,utils}`.
  `site.config` harness and Docker skipped, as instructed. Verified by `next build` (type-check +
  compile green).
- **TH1 — Test harness.** Vitest (unit, node env default; jsdom opt-in per-file) + Playwright
  (E2E, Chromium, auto-boots the dev server). Smoke suites pass (3 unit, 1 e2e). Scripts:
  `test`, `test:watch`, `test:e2e`.
- **A2 — Supabase connect.** Verified with `SELECT 1` via `prisma db execute`.
- **A3 — Prisma schema + migration.** Real-shape schema; migration `…_init` applied cleanly.
- **A4 — Seed.** 3 users (1 admin, 2 students), 1 course, 3 ContentNodes (1 container + 2 lessons),
  2 enrollments: one **uncapped**, one **capped at 120s** (the 2-min lockout demo, D4).

## Technical realities discovered (reusable for every fork)

- **shadcn style is `base-nova`**, which builds on **Base UI** primitives (`@base-ui/react`), not
  Radix. shadcn was realigned to the CONTEXT §4 `shared/` layout: components → `@/shared/ui`,
  the `cn` util → `@/shared/utils/cn` (via `components.json` aliases), so future `shadcn add`
  lands in the right place.
- **Prisma 7 (7.8.0) changed the model significantly:**
  - Generator is **`prisma-client`** (not `prisma-client-js`), output to **`src/generated/prisma`**
    (gitignored; regenerated via a `postinstall: prisma generate` script).
  - Uses **driver adapters** — the client is constructed as
    `new PrismaClient({ adapter: new PrismaPg({ connectionString }) })` (`@prisma/adapter-pg`),
    not a bare `new PrismaClient()`.
  - The connection URL lives in **`prisma.config.ts`** (`datasource.url`, loaded via
    `import "dotenv/config"`), **not** `url = env("DATABASE_URL")` in the schema. The config
    object accepts `url`/`shadowDatabaseUrl` only — **no `directUrl`** field (unlike Prisma ≤6).
  - The seed command is configured under `migrations.seed` in `prisma.config.ts`
    (`tsx prisma/seed.ts`), run via `prisma db seed`.
- **Supabase connection gotcha (IPv4 vs IPv6):** the **Direct connection**
  (`db.<ref>.supabase.co:5432`) is **IPv6-only** and fails with `P1001 Can't reach database server`
  on a typical IPv4 network. Fix: use the **Session pooler** string
  (`aws-…pooler.supabase.com:5432`) — note its username has the project ref appended
  (`postgres.<ref>`). `prisma migrate dev` worked through the Session pooler with **no shadow-DB
  block** on the free tier.
- **`prisma db pull` is destructive against an empty DB** — it would overwrite the authored schema
  with the empty introspection. Connectivity was verified with `SELECT 1` instead; `migrate dev`
  both connects and applies.
- Next inferred the wrong workspace root (a parent-dir lockfile); pinned with
  `turbopack.root = __dirname` in `next.config.ts`.

## Schema decisions made in-flow

- **Auth tables hand-written to Better Auth shape** — `User`, `Session`, `Account`, `Verification`
  with `@@map` to lowercase tables. A `Role` enum (`student|teacher|admin`) lives on `User`. Lane B
  must run `npx @better-auth/cli generate` to reconcile exact field names against the installed
  version before relying on them.
- **Resume position stored on `Enrollment`** as `lastPositionSeconds` (the plan offered
  Enrollment-or-ContentNode). Chosen because Phase 1 is a flat one-lesson demo; per-lesson resume
  is a later concern (alongside the deferred recursive progress rollup).
- Enums `AccessType` (`lifetime|duration`) and `ContentNodeType` (`container|lesson`); the
  recursive `ContentNode` self-relation is real even though used flat.

## Carry-forward for downstream lanes

- **No login credentials were seeded** — Better Auth isn't wired in Lane A, so the seeded users
  have no password/account rows. Lane B provisions login (and can re-seed credentials).
- **Lesson `bunnyVideoId` is a placeholder** (`REPLACE_WITH_REAL_BUNNY_VIDEO_ID`). Lane C's Bunny
  spike supplies the real id; re-run the seed with `BUNNY_DEMO_VIDEO_ID` set to fill it in.
- `web/.env.example` documents the env contract (DATABASE_URL, Better Auth secret/URL, Bunny keys);
  `web/.env` holds the real secret and is gitignored.
