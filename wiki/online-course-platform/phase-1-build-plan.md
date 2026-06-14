---
Title: Phase 1 Build Plan & Eng-Review Decisions
Updated: 2026-06-14
Sources: /plan-eng-review phase 1, 2026-06-05; CONTEXT.md (living spec); Lane A foundation build notes, 2026-06-05; Lane B auth build notes, 2026-06-06; Lane E course-site reframe (grill), 2026-06-09; Lane D watermark + integration reframe (grill), 2026-06-14
Raw: [PHASE1-BUILD](../../raw/docs/plan-eng-reviews/phase-1/PHASE1-BUILD.md); [phase-1-TODOS](../../raw/docs/plan-eng-reviews/phase-1/TODOS.md); [lane-a-build-notes](../../raw/docs/plan-eng-reviews/phase-1/2026-06-05-lane-a-foundation-build-notes.md); [lane-b-build-notes](../../raw/docs/plan-eng-reviews/phase-1/2026-06-06-lane-b-auth-build-notes.md); [lane-e-course-site-reframe](../../raw/docs/plan-eng-reviews/phase-1/2026-06-09-lane-e-course-site-reframe.md); [lane-d-watermark-grill](../../raw/docs/plan-eng-reviews/phase-1/2026-06-14-lane-d-watermark-grill.md)
---

# Phase 1 Build Plan & Eng-Review Decisions

The 2026-06-05 `/plan-eng-review` turned the Phase 1 *outcome* (a looks-finished, ID-watermarked
demo — see [Roadmap & Phases](roadmap-and-phases.md)) into a build-ready plan. The headline result:
the review **deliberately expanded Phase 1** from "a ~½-day Bunny spike + a simple player" into the
**full real `features/video-protect` core** — heartbeat token re-mint, single-session enforcement
*inside* that heartbeat, and watch-time-cap enforcement. The bet: building these in real shape now
costs little extra and Phase 4 inherits all of it, versus a throwaway demo that gets rewritten.

> **⚠️ The standing tension.** This expansion is more than the original two-week estimate assumed.
> Re-check it against the **2026-07-02** hard date ([Business Strategy & the Wedge](business-strategy-and-wedge.md))
> before committing. If the date is at risk, the most defensible thing to drop back is the cap
> **enforce**-branch (keep accumulate-only). A date beats perfection.

## Refinement vs the roadmap

The [Roadmap & Phases](roadmap-and-phases.md) article (from the wedge session) frames Phase 1 as
**spikes-first** — a ~½-day Bunny spike, a watermark spike, *then* scaffold — and does not mention
the heartbeat at all. This eng-review **refines that** (not a contradiction): it reorders to
**foundation-first** (scaffold + DB + schema before the spikes can land in real folders) and pulls
the heartbeat re-mint loop, session-boot, and cap enforcement **into Phase 1**, because the
exit-criteria token URL is short-TTL and would otherwise freeze a >5-min demo lesson mid-pitch.

## Locked decisions

| # | Decision | Choice | Why it was raised |
|---|---|---|---|
| D1 | Bunny token lifetime | **Build the re-mint heartbeat now** (short-TTL + re-mint per beat) | A ~5-min TTL freezes a longer demo lesson without re-mint |
| D2 | Demo database | **Supabase Postgres now** (real engine parity) | Real-shape schema + heartbeat clock math must survive to Phase 4 |
| D3 | Single-session enforcement | **Enforce in heartbeat + re-mint** (revoked → 401 → refuse; old device dies in ~1 beat) | Survives the "open two tabs" test a burned tutor runs |
| D4 | Watch-time cap | **Build enforce-branch, guard on `null`**; seed a 2-min cap on a test enrollment | The cap is the real anti-share lever; otherwise it ships untestable |
| D5 | Test stack | **Vitest (unit) + Playwright (E2E)** | The heartbeat clock math silently miscounts without unit tests |
| D6 | Re-mint cadence | **Per-beat (simple)** now; near-expiry optimization deferred | ~10× more Bunny calls than needed, but harmless at demo scale |
| D7 | Deploy target | **Vercel** (Layer-1, zero-config for Next.js, free tier) | Fastest path to a live URL; reversible (template stays host-agnostic) |
| D8 | Enrollment grant | **Tiny admin-only server action** creating a real Enrollment row | The "manual toggle"; demo itself runs off pre-seed |

**Assumptions (overridable):** Vercel over Railway/Coolify; **password reset deferred** to Phase 3/4
(not in exit criteria); **public preview-lesson route deferred** (the `isPreview` flag exists on
ContentNode, but the demo logs in).

## Real-shape mandate (do NOT shortcut)

The demo is a vertical slice of the real template, not a throwaway. Defer whole modules freely, but
build these in real shape — see [Course Content & Access Model](course-content-and-access-model.md):

- **Enrollment** with real fields: `watchSecondsUsed`, `watchCapSeconds`, `expiresAt`, `lastBeatAt`.
- **ContentNode** as a real row even if used flatly.
- **Watermark** session-seeded + moving (name + email + **masked sample** ID) — see
  [Video Protection & Watermark](video-protection-and-watermark.md).
- **Heartbeat** exactly per the clamp algorithm: `credited = min(now - lastBeatAt, MAX_INTERVAL)`.

## Critical failure modes (became P1 tasks)

The review flagged two **silent** failures as critical — no test, no error handling, invisible:

- **Watermark render failure → video plays *unmarked*.** The worst case: the product's whole value
  vanishes and the demo still looks fine. Fix: **fail-closed** (don't play unmarked) + an E2E that
  asserts the overlay is present.
- **Re-mint call failure (Bunny down/network) → silent freeze mid-play.** Fix: retry + a
  "reconnecting…" state, plus an integration test that forces a Bunny error.

Plus three visible-but-unhandled paths: 401 → "logged out elsewhere" UI; cap reached → "watch time
used up" message; token-expiry boundary → re-mint cadence must stay under TTL.

## Build sequence — parallel lanes

```
Lane A (foundation, blocks all):  scaffold → Prisma schema (Supabase) → seed (course + 2-min-cap enrollment)
After A, in parallel worktrees:
  Lane B: features/auth        (login + single-session)
  Lane D: features/player      (watermark overlay — DOM only)
  Lane E: features/course-site (course-site demo — reframed 2026-06-09; see below)
Lane C: features/video-protect (Bunny spike → mint → heartbeat → re-mint → cap-enforce)
        └─ waits on B's sessionGuard. The long pole.
Player integration (player + watermark + resume + speed)
        └─ waits on C + D; shares features/player/ with D → sequential after D
Deploy (Vercel) + seed real content ── last
```

> **⚠️ Superseded for Lane D (2026-06-14).** The "Lane D parallel to B/C, then a separate Player
> integration" split above existed only for parallelism. With B/C/E built, that rationale is gone —
> **Lane D and the hermetic half of Player integration are now one effort**. See "Lane D — reframed"
> below.

The full ordered, build-ready task list (A1–A4, B1–B4, C1–C5, D1–D3, E1, P1–P3, G1, DP1–DP4, TH1)
lives in the [raw build spec](../../raw/docs/plan-eng-reviews/phase-1/PHASE1-BUILD.md).

## Lane A — built (2026-06-05)

The foundation lane (A1–A4 + TH1) is built, committed (`feat(web): scaffold Phase 1 Lane A
foundation`), and pushed. The app lives in a **`web/`** subdirectory. Everything was verified:
`next build` green, Vitest + Playwright smoke suites pass, the `…_init` migration applied to
Supabase, and the seed loaded **3 users · 1 course · 3 ContentNodes · 2 enrollments** (one
uncapped, one capped at 120s for the lockout demo). Stack as built: Next.js 16.2 / React 19 /
Tailwind v4 / shadcn (`base-nova` style) / **Prisma 7**. Full record in the
[Lane A build notes](../../raw/docs/plan-eng-reviews/phase-1/2026-06-05-lane-a-foundation-build-notes.md).

| Task | Status |
|---|---|
| **A1** Scaffold (Next + TS + Tailwind + shadcn) + feature-folder tree | ✅ Done |
| **TH1** Vitest + Playwright harness | ✅ Done |
| **A2** Supabase project + `DATABASE_URL` + connect | ✅ Done |
| **A3** Prisma schema (real shape) + `migrate dev` | ✅ Done |
| **A4** Seed (admin/students/course/nodes + 2 enrollments) | ✅ Done |

**Lane C** (hermetic core built 2026-06-14, live half owed), **Lane D + player integration**
(reframed 2026-06-14 — combined; not yet built), **grant (G1)**, and **deploy (DP1–DP4)** remain
(Lane B and Lane E are built — see below; **Lane E was reframed 2026-06-09** — see "Lane E —
reframed"; **Lane D reframed 2026-06-14** — see "Lane D — reframed").

**Realities that bind the parallel lanes:**

- **Prisma 7 is a different shape than the stack table implies** — `prisma-client` generator +
  **driver adapters** (`PrismaPg`), connection URL in `prisma.config.ts` (not `env()` in the
  schema). See [Template Architecture](template-architecture.md).
- **Supabase Direct connection is IPv6-only** → use the **Session pooler** (port 5432, username
  `postgres.<ref>`) on IPv4, or `migrate`/`db pull` fail with `P1001`.
- **Auth tables are hand-written to Better Auth's shape** — **Lane B must run
  `npx @better-auth/cli generate`** to reconcile field names before relying on them, and the seed
  creates **no login credentials** (Lane B provisions them).
- **Lesson `bunnyVideoId` is a placeholder** — Lane C's Bunny spike supplies the real id; re-run
  the seed with `BUNNY_DEMO_VIDEO_ID` set.
- Resume is stored on **`Enrollment.lastPositionSeconds`** (flat-course Phase 1 choice).

## Lane B — built (2026-06-06)

The auth lane (B1–B4) is built **test-first**, committed (`feat(web): build Phase 1 Lane B auth…`
`534e65c` + the `/login` panel `5b83f72`), and pushed to `origin/features/auth` (PR pending — no
`gh` on the build box). **Better Auth 1.6.14** is wired on Prisma/Postgres with email+password,
single-active-session enforcement, and the shared `sessionGuard` the player + heartbeat will gate
on. Everything was verified: `vitest` 13/13, `tsc` + `eslint` clean, `next build` green, **and a
live Supabase round-trip** — signup/login/logout plus the two-device boot (a second login revokes
the first within one request; the DB ends with 0 sessions for the test user). Full record in the
[Lane B auth build notes](../../raw/docs/plan-eng-reviews/phase-1/2026-06-06-lane-b-auth-build-notes.md).

| Task | Status |
|---|---|
| **B1** Better Auth email+password (Prisma adapter, route handler, react client) | ✅ Done |
| **B2** Single active session (session-create hook; revoke = delete the stale row) | ✅ Done |
| **B3** `sessionGuard` (pure `validateSession` in `shared/auth` + cookie wrapper in `features/auth`) | ✅ Done |
| **B4** Unit tests, written red first (`sessionsToRevoke`, `validateSession`) | ✅ Done |

**Realities that bind the downstream lanes:**

- **Import `betterAuth` from `better-auth/minimal`, not the default entry** — the default statically
  bundles the Kysely adapter, whose transitive `kysely@0.29.2` has a broken `dist/index.js` export
  that breaks `next build`. Minimal mode (bring-your-own-adapter) sidesteps it; we pass the Prisma
  adapter. See [Template Architecture](template-architecture.md).
- **The auth instance is `server-only`-guarded** (`auth.ts`, `session-guard.server.ts`) so it can
  never leak into a client bundle. The session cookie is signed, so the guard verifies it via
  `auth.api.getSession` rather than matching the raw cookie against the DB.
- **`sessionGuard` / `validateSession` have no runtime caller yet** — they are the seam **Lane C**
  consumes. Route the heartbeat through the pure `validateSession` so the unit-tested 401 policy is
  the one shipping. See [Video Protection & Watermark](video-protection-and-watermark.md).
- The `npx @better-auth/cli generate` reconcile flagged in Lane A was **skipped** — the live
  round-trip validated the hand-written schema against Better Auth's shape empirically.

## Lane E — reframed: course-site demo (2026-06-09)

A `/grill-me` session reframed Lane E. The original Lane E shipped a Coursemark **marketing** page
(a SaaS-style pitch *about* the watermark: hero/features/pricing/faq, audience = the tutor) — built
and **preserved on branch `features/marketing`** (commit `134982c`). It is **superseded as the
Phase 1 pitch surface** by the tutor's *own* **course website**: a thin, clickable demo path a
*student* would browse, shown *to* the tutor as "this is what you'd get." The watermark stays the
star — **shown live in the player, not told in copy**. Full record:
[Lane E course-site reframe](../../raw/docs/plan-eng-reviews/phase-1/2026-06-09-lane-e-course-site-reframe.md).

**Why the reframe is the stronger pitch:** a tutor is more convinced walking *their own* site into
a protected player than reading a pricing page; it also aligns with the template vision (CONTEXT §12,
"customer-focused landing page + course catalog"), so the pages survive to Phase 4 instead of being
thrown away. It is still a **thin demo wrapper, not a storefront** — no cart, no real checkout, no
SEO polish.

**Shape — four routes, one seeded course flowing through all; catalog + detail public, watch gated:**

```
/              landing  → hero + "Browse courses"   → /courses
/courses       catalog  → card grid (from DB)        → /courses/[slug]
/courses/[slug] detail  → lesson list                → /watch/[lessonId]
/watch/[lessonId] watch → gated; the demo payoff
```

- **Landing** is a plain course-site landing — **no** watermark/pitch copy, pricing, or FAQ (those
  stay on the preserved marketing page). The "aha" moves entirely into the player.
- **Gating** is three-way on "Start watching": logged-out → `/login`→back; enrolled → player;
  **not-enrolled → plain "no access yet" message** (no buy flow — Phase 4). The demo logs in as the
  pre-seeded enrolled student.
- **Catalog** seeds **3 courses** (1 playable golden path, 2 filler that dead-end gracefully) so the
  shelf reads stocked without a fragile faked catalog.
- **Schema ripple (Lane A):** add `Course.slug @unique`, `thumbnailUrl?`, `priceTHB?` (**price is
  display-only, inert until Phase 4 wires payments**) — one migration; seed grows 1→3 courses.
- **Placeholder watch page on this branch:** Lanes C/D + integration aren't built yet, so
  `/watch/[lessonId]` is a **gated stand-in** (the static watermark mock behind the **real**
  `sessionGuard` + enrollment gate). Makes the click-path work end-to-end *today*; the real Bunny
  player **replaces it at the identical route** when integration lands (an expected, intended merge
  collision).

**Branch + folder:** new branch **`features/course-site`** off `features/marketing`, new
`features/course-site/` folder; the marketing files are **left untouched** (preserved, not deleted).
`site-nav` / `site-footer` are rebranded in place on this branch only.

> **⚠️ Scope vs the hard date.** This becomes the Phase 1 pitch surface, but it **does not shorten
> the critical path** — the *watermark-real* demo still gates on Lanes C/D (this branch proves the
> *site + flow*, not the watermark tech). Scope is bigger than the original "one landing page" (4
> routes + 3-course seed + 3 schema fields + placeholder watch). Acceptable against **2026-07-02**
> *only if it doesn't steal time from the watermark lanes* — the actual star. If the date gets
> tight, **cut the filler courses and the price tag first.**

## Lane D — reframed: combined with hermetic Integration (2026-06-14)

A `/grill-me` session walked the Lane D decision tree and **collapsed Lane D into the hermetic half of
the Player-integration lane**. The original split (Lane D "watermark, DOM only" parallel to B/C; a
separate integration after C + D) existed for **one reason — parallelism**. With B/C/E built that
rationale is dead: an isolated, consumer-less overlay buys nothing and costs rework (you'd guess the
component's API, then re-open `features/player/` for integration). Full record:
[Lane D watermark grill](../../raw/docs/plan-eng-reviews/phase-1/2026-06-14-lane-d-watermark-grill.md).

**One branch builds it all (hermetically):** the watermark overlay, the real `<CoursePlayer>`
assembly over `<video>`, the fail-closed gate wired to C4's *actual* `ProtectionStatus`, speed
control, resume, and the mock→real swap at `/watch`. The Bunny-creds pieces (C1 live spike, E2E flow
5, DP4 live smoke) **stay deferred** — they can't close hermetically (see
[TODOS](../../raw/docs/plan-eng-reviews/phase-1/TODOS.md)).

**Locked decisions:**

- **Fail-closed = one derived gate.** `canPlay = watermarkReady && status === "ok"` is the only thing
  that allows `play()`. Three layers, any one blocks: missing identity (guard before mount), render
  throw (error boundary → not-ready), never-signaled-ready (default `false`). See
  [Video Protection & Watermark](video-protection-and-watermark.md).
- **Drift = JS seeded PRNG, not CSS keyframes.** Every ~4–6s a pure PRNG yields the next position
  (via `transform`); keyframes rejected (identical for every viewer, no fingerprint).
  `prefers-reduced-motion` → instant jump, still moves. Seed = **`session.id`** (already returned by
  `sessionGuard`) — gives the session-seeded path *and* a deterministic, unit-testable sequence.
- **Identity = server-sourced props.** `/watch` assembles `{name, email, maskedId, seed}`; the client
  reads identity only from props. `maskedSampleId` promoted into `features/player`, email-derived
  **sample** for Phase 1 (no real citizen ID pre-sale).
- **D3 E2E already exists.** LE-8's watermark test (`getByTestId("watermark")` + name/email) survives
  the swap unchanged **with no Bunny** — the overlay renders *independent of the token* (a credless
  viewer gets `mint → 500`, no playback, but the watermark is still mounted). Drift + fail-closed +
  `canPlay` are proven in **RTL component tests** (deterministic), not a flaky timing E2E.
- **Branch + swap.** `features/player` off `features/video-protect` (only base with C's controller
  *and* `/watch` + mock). Delete `player-mock.tsx`; rewrite `/watch` in place (gate untouched,
  `<PlayerMock>` → `<CoursePlayer>`, keep `data-testid="watermark"`). Main-merge order:
  `video-protect → player`.
- **Assembly.** One `<CoursePlayer>` (`"use client"`) **reuses** C's `controller` + `hls-loader`;
  hls.js dynamic-imported in a mount effect (no SSR — AGENTS.md). Overlay stays a separate
  presentational module. `reconnecting` → toast (don't force-pause); terminal states pause.
- **Resume / speed.** Separate `savePosition(lessonId, seconds)` action (heartbeat-core untouched),
  debounced + `pagehide` flush; seek on `loadedmetadata`. Speed = ephemeral `playbackRate` buttons;
  wall-clock cap accounting already handles 2× correctly.

**Eng-review refinements (2026-06-14, `/plan-eng-review`):** three gaps the grill left unstated,
now locked.

- **A1 — Token bootstrap = mint-bootstrap, heartbeat-sustains.** The token ref starts `null` and
  `/heartbeat` returns no `hlsUrl`, so the player must NOT `loadSource()` against a token-less URL
  (Bunny 401 on the first playlist fetch). On mount: POST `/api/video-protect/mint` once →
  seed `createTokenRef({token, expires})` **and** read `hlsUrl` from the response → `loadSource(hlsUrl)`
  → `controller.start()` sustains via re-mint. Reuses `mintToken`'s URL construction (no client-side
  URL dup), removes the null-ref race. `/mint` was built for exactly this split.
- **A2 — Bootstrap failure = overlay-over-poster + per-reason terminal message.** With mint-bootstrap
  the no-creds/hermetic case hits `/mint → 500 {misconfigured}` *at load*. Render the watermark
  overlay over a static poster **plus** an honest terminal message per reason (500 → "Video
  unavailable", 403 capped/expired → the matching message); never enter the reconnecting retry loop
  at bootstrap. The overlay MUST still mount so `course-site.spec.ts:76` stays green with no Bunny.
- **CQ1 — `savePosition` gated like every other write.** The server action runs `sessionGuard` +
  `authorizeLesson` (resolve `lessonId` → enrollment) before writing, scoping the write to the
  caller's own enrollment row, and clamps `seconds` to `[0, duration]` server-side. A server action
  is a public POST — ungated it is an IDOR write of `Enrollment.lastPositionSeconds`. Reuses the
  exact gate the heartbeat uses (no new auth logic). The `/watch` enrollment `select` adds
  `lastPositionSeconds` to feed the resume seek.

> **⚠️ Does not shorten the critical path.** This proves the *watermark + player assembly + fail-closed
> + resume* hermetically; the *real-playback* demo still gates on Bunny credentials. And combining
> means no independently-reviewable "watermark-only" PR before the assembly.

## Test plan

- **Unit (Vitest, ★★★) — the four risk units:** heartbeat clock math (first beat, clamp, suppressed
  beats die, spam credits nothing); watch-cap boundary (`<`, `==`, `>`, `null`); single-session
  revocation + `sessionGuard()` 401; `mintToken()` gating.
- **E2E (Playwright) — 6 demo-critical flows:** watch+watermark identity; resume+speed; second-device
  boot; cap lockout; token-expiry continuity; unenrolled denied.

## Deferred TODOs (surfaced here)

- **Re-mint cadence optimization** (re-mint only near TTL expiry) → Phase 4.
- **Bunny referrer/domain-lock config** (add `localhost` for the spike; re-check after each redeploy)
  → Phase 1 operational checklist.

See the [raw TODOs](../../raw/docs/plan-eng-reviews/phase-1/TODOS.md) for full context.

## See Also

- [Roadmap & Phases](roadmap-and-phases.md) — the Phase 1 outcome this plan realizes (and refines).
- [Video Protection & Watermark](video-protection-and-watermark.md) — the heartbeat re-mint, single-device lock, and fail-closed watermark.
- [Course Content & Access Model](course-content-and-access-model.md) — the real-shape Enrollment + the heartbeat/cap algorithm.
- [Template Architecture & Delivery Model](template-architecture.md) — the stack and feature-folder seams this builds into.
- [Business Strategy & the Wedge](business-strategy-and-wedge.md) — the hard date and why the watermark is the product.
