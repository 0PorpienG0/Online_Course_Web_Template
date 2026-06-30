---
Title: Template Architecture & Delivery Model
Updated: 2026-06-05
Sources: CONTEXT.md §§1–5 (living spec); PRD-01 stack notes; Lane A foundation build notes, 2026-06-05
Raw: [CONTEXT.md](../../raw/CONTEXT.md); [PRD-01](../../raw/docs/PRD-01-core-watch-path.md); [lane-a-build-notes](../../raw/docs/plan-eng-reviews/phase-1/2026-06-05-lane-a-foundation-build-notes.md)
---

# Template Architecture & Delivery Model

> **⚠️ AMENDED — 2026-07-01 pivot.** See [Pivot — Secure Learning System & Native Delivery](pivot-secure-learning-system.md). Stack core (Next.js / TS / Postgres / Prisma / Better Auth / Tailwind / Bunny) still holds, but: delivery is now **native shells (Capacitor mobile + Electron desktop) wrapping the web app over a remote URL**, not a PWA/web-only fork; the `ecommerce` + `payments` feature folders are **cut**; authorization moves to **capability checks** (Better Auth access-control); student video playback is **shell-only** (web = admin/login). Per-client *app publishing* is deferred to client #2 (build the shell client-agnostic now).

One reusable **template** is built first. When a client signs on, the template is **forked** →
features they bought are enabled via config → their brand tokens are applied → it deploys as a
standalone site on its own domain, with its own database, video library, and deploy.

**Key principle:** the *code* stays a single uniform template across all clients (a bugfix or new
feature flows to everyone via `git pull`); only *configuration, theme, and deployment* differ per
fork. The fork/variant machine itself is deferred to Phase 7 — see
[Roadmap & Phases](roadmap-and-phases.md) — and only pays off at 2+ clients.

## Delivery model — fork-per-client

| Decision | Choice | Why |
|---|---|---|
| How a client site exists | **Fork-per-client** | Own repo + DB + deploy + domain. Strong data isolation; sells naturally as "your own site." Operational cost (N deployments) accepted. |
| Feature on/off | **Runtime config flags, code stays** | All forks ship all feature code; `src/config/site.config.ts` + env flips features. Disabled features gated at the module boundary (`if (config.features.pdfs) …`). |
| Per-client **design** | **Component-variant library + config selection** | Ship many *semantic* variants per section (`HeroCentered`/`HeroSplit`, `PricingTable`/`PricingCards`); each fork picks one via config. New looks are added **upstream** as variants, never hand-edited in a fork. |

**Rejected:** multi-tenant SaaS (avoids `tenant_id` on every row + cross-client leak risk);
deleting folders per fork (causes divergence); build-time tree-shaking (more tooling, can't
toggle without redeploy); **editing components inside a fork** — the one forbidden move, where a
fork starts to diverge and `git pull` begins to conflict.

**The only files a fork may edit:** `src/config/site.config.ts` (flags + variant selections +
settings), one **theme-tokens** file (brand skin), and `.env` (untracked secrets). Everything
else is upstream-owned, so `git pull upstream main` only touches upstream files → no conflicts.

**Tokens vs variants:** a *token* = skin (color / font / radius); a *variant* = structure /
layout. Reach for a token first; add a variant only when the layout genuinely differs. The
variant library applies to the **marketing surface** (hero / pricing / faq / testimonials);
functional surfaces (player, dashboard, checkout) ride on theme tokens only.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js (App Router), unified** | One TS codebase; SSR/SSG for public SEO pages, client components for player/dashboard/admin. Route handlers + server actions = the backend. Maps cleanly to a modular monolith. |
| Language | **TypeScript** | One language end-to-end. |
| Database | **PostgreSQL on Supabase** | Managed, generous free tier per fork, strong relational integrity. Supabase as **DB host only**. |
| ORM | **Prisma** (v7: `prisma-client` generator + driver adapters) | Declarative schema = backbone of the monolith; generated types, clean migrations. |
| Auth | **Better Auth** (NOT Supabase Auth) | Server-side sessions in OUR Postgres → real-time single-device enforcement, no per-user fees. Supabase Auth's JWT/refresh model makes hard single-session enforcement awkward. *As built (Phase 1 Lane B): wired via the `better-auth/minimal` entry — the default entry bundles a Kysely adapter whose transitive `kysely@0.29.2` breaks `next build`; the instance is `server-only`-guarded.* |
| Styling / UI | **Tailwind + shadcn/ui** | Components copied into the repo (we own them); theme via CSS variables → a brand = one tokens file. |
| Email | **Resend**, behind a `Mailer` interface | Great DX + React email templates; swappable to SES/SMTP per client via env. |
| Video | **Bunny Stream** | Token auth + direct resumable upload. |
| Deployment | **Host-agnostic** (Dockerized + env config) | Final host (Coolify / Vercel / Railway) chosen later. Hard constraint: no host-specific APIs in core. |

> **Phase 1 eng-review additions (2026-06-05):** the **test stack** is **Vitest (unit) + Playwright
> (E2E)**, and the **Phase 1 demo deploys to Vercel** (Layer-1, zero-config) — a *demo-host* choice
> only; the template stays host-agnostic and the permanent host decision is still deferred. See
> [Phase 1 Build Plan & Eng-Review Decisions](phase-1-build-plan.md).

> **As-built notes (Lane A, 2026-06-05)** — concrete stack realities every fork inherits:
> - **Prisma 7** doesn't put the URL in the schema. The `prisma-client` generator outputs to
>   `src/generated/prisma`, and the client is built with a **driver adapter**:
>   `new PrismaClient({ adapter: new PrismaPg({ connectionString }) })`. The connection URL lives in
>   `prisma.config.ts` (`datasource.url`), which also configures the seed (`migrations.seed`).
> - **Supabase connection:** the **Direct connection** (`db.<ref>.supabase.co:5432`) is **IPv6-only**
>   and fails with `P1001` on IPv4 networks — use the **Session pooler** (`…pooler.supabase.com:5432`,
>   username `postgres.<ref>`). `migrate dev` works through it with no shadow-DB block on the free tier.
> - **shadcn** ships the `base-nova` style (built on **Base UI**), aligned here to the `shared/ui` +
>   `shared/utils` layout. The app lives in a **`web/`** subdirectory.
>
> Full record: [Lane A build notes](../../raw/docs/plan-eng-reviews/phase-1/2026-06-05-lane-a-foundation-build-notes.md).

## Modular monolith — feature-based folders

A single deployable app, internally carved into self-contained feature modules; each owns its
UI, server logic, and data access. This is what makes config-flag toggling clean — each folder
is a seam switched on/off at one boundary.

```
src/
  config/          site.config.ts  (flags + theme tokens + settings)
  features/
    auth/          login, signup, reset, single-device session logic
    courses/       recursive ContentNode tree, lessons, PDFs, progress
    ecommerce/     catalog, cart, checkout, slip upload
    payments/      SlipOK verification + strict matching + dedupe + review queue
    player/        Bunny player, watermark overlay, speed, resume, heartbeat
    video-protect/ token URL minting, single-device gate, cosmetic speed-bumps
    admin/         user mgmt, slip review queue, access extension, teacher mgmt
    teacher/       scoped dashboard: own course CRUD + tree builder + Bunny upload
  shared/          ui (shadcn), db (prisma client), mailer, utils, auth guards
```

**Clarification:** "modular monolith + feature folders" is how code is *organized* (structure);
"feature flags" are what happens to a feature *at runtime* in a fork (behavior). Complementary
layers, both in use.

## Roles & permissions

Three roles — **Student / Teacher / Admin** — with courses owned via a `teacherId`.

- **Admin** owns: payments, slip-review queue, user banning, password reset, course-access
  extension, teacher management, and all courses.
- **Teacher** owns *only their own* courses: content CRUD, recursive tree builder, Bunny upload,
  PDFs, preview flags, per-course access-policy editing.
- **Student** owns: buying, watching, progress.

**Revenue model:** owner keeps all revenue; **teachers are staff** — no payouts, commission, or
marketplace accounting (all slips → one bank account). A revenue-split marketplace is an
explicitly out-of-scope future config-flagged extension. See
[Business Strategy & the Wedge](business-strategy-and-wedge.md).

## See Also

- [Course Content & Access Model](course-content-and-access-model.md) — the `courses/` feature internals.
- [Payments & Slip Verification](payments-and-slip-verification.md) — the `payments/` feature.
- [Video Protection & Watermark](video-protection-and-watermark.md) — `player/` + `video-protect/`.
- [Phase 1 Build Plan & Eng-Review Decisions](phase-1-build-plan.md) — the stack/test/deploy choices for the first build.
- [Roadmap & Phases](roadmap-and-phases.md) — when the fork/variant machine (Phase 7) gets built.
- [M1 Watch-Path PRD](m1-watch-path-prd.md) — the first slice on this stack.
