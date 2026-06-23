# Phase 1 — Build Spec (post eng-review)

> Output of `/plan-eng-review phase 1` on **2026-06-05**.
> Source plan: `[raw/docs/phases/phase-1-looks-finished-demo.md](raw/docs/phases/phase-1-looks-finished-demo.md)` ·
> Architecture truth: `[raw/CONTEXT.md](raw/CONTEXT.md)`.
> This doc captures the **decisions, scope, tests, and tasks** the review locked in. Build from here.

## Goal (unchanged)

An ID-watermarked player + one clean landing page + login, deployed to a real URL, pitchable to one
burned tutor by the hard date. The watermark **is** the product.

## ⚠️ Scope note (read first)

The review **deliberately expanded** Phase 1 from the original "~½ day Bunny spike + simple player"
into the **full real `features/video-protect` core**. This is the right real-shape call (Phase 4
inherits all of it), but it is **more than the original two-week estimate assumed**. Re-check the
estimate against the **2026-07-02** hard date before committing. If the date is at risk, the most
defensible thing to drop back is the cap **enforce**-branch (keep accumulate-only). A date beats
perfection.

## Locked decisions


| #   | Decision                   | Choice                                                                                          | Source     |
| --- | -------------------------- | ----------------------------------------------------------------------------------------------- | ---------- |
| D1  | Bunny token lifetime       | **Build the re-mint heartbeat now** (short-TTL + re-mint per beat)                              | Step 0     |
| D2  | Demo database              | **Supabase Postgres now** (real engine parity, schema survives to Phase 4)                      | Arch 1     |
| D3  | Single-session enforcement | **Enforce in heartbeat + re-mint** (revoked session → 401 → refuse; old device dies in ~1 beat) | Arch 2     |
| D4  | Watch-time cap             | **Build enforce-branch, guard on `null`**; seed a 2-min cap on a test enrollment                | Code 3     |
| D5  | Test stack                 | **Vitest (unit) + Playwright (E2E)**                                                            | Test       |
| D6  | Re-mint cadence            | **Per-beat (simple)** in Phase 1; near-expiry optimization → `[TODOS.md](TODOS.md)`             | Perf       |
| D7  | Deploy target              | **Vercel** (Layer-1 zero-config for Next.js, free tier)                                         | Build plan |
| D8  | Enrollment grant           | **Tiny admin-only server action** creating a real Enrollment row; demo runs off pre-seed        | Build plan |


### Assumptions (override if you disagree)

- **Vercel** for deploy (vs Railway/Coolify) — reversible, boring, fastest path to a live URL.
- **Password reset deferred** — Better Auth + Resend `Mailer` (CONTEXT §12) is not in the exit criteria; add in Phase 3/4.
- **Public preview lessons deferred** — the demo logs in; the `isPreview` flag exists on ContentNode but no public preview route in Phase 1.

## Real-shape mandate (do NOT shortcut)

- **Enrollment** with real fields: `watchSecondsUsed`, `watchCapSeconds`, `expiresAt`, `lastBeatAt` (CONTEXT §7).
- **ContentNode** as a real row even if used flat (CONTEXT §6).
- **Watermark** session-seeded + moving, name + email + **masked sample** ID (CONTEXT §10).
- Heartbeat algorithm exactly per CONTEXT §7: `credited = min(now - lastBeatAt, MAX_INTERVAL)`.

## NOT in scope (deferred)

Cart / checkout / SlipOK (Phase 4) · real citizen-ID + PDPA (Phase 3+; demo uses masked sample ID) ·
recursive tree builder · multi-teacher · PDFs · theming tokens · variant library · admin review queue ·
`site.config` flag harness · Docker · host-agnostic infra (Phase 7) · burned-in/forensic watermark ·
hardware DRM · anomaly detection (Phase 8) · re-mint cadence optimization (Phase 4) ·
password reset (Phase 3/4) · public preview-lesson route (later) · progress rollup CTE (flat course, not needed).

## Build sequence + parallelization

Lane A is the foundation and blocks everything. After it, B/D/E run in parallel worktrees.

```
Lane A (foundation, blocks all):  Scaffold → Prisma schema (Supabase) → seed course + test enrollment(2-min cap)
After A, in parallel:
  Lane B: features/auth        (login + single-session)
  Lane D: features/player      (watermark overlay — DOM only)
  Lane E: features/course-site (course-site demo: landing + catalog + detail + placeholder watch)
          └─ reframed 2026-06-09; supersedes the preserved marketing page as the pitch surface
Lane C: features/video-protect (Bunny spike → mint → heartbeat → re-mint → cap-enforce)
        └─ waits on B (needs session guard). This is the long pole — start it the moment B's guard exists.
Player integration (player + watermark + resume + speed)
        └─ waits on C + D. ⚠️ shares features/player/ with Lane D → sequential after D.
Deploy + seed real content ── last
```

## Critical failure modes (must handle — these became P1 tasks)


| Codepath                | Failure                                                           | Required handling                                                         |
| ----------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Watermark render**    | JS error → video plays **unmarked** (product value silently gone) | **Fail-closed**: don't play unmarked; E2E asserts overlay present (T2)    |
| **Re-mint call**        | Bunny down/network → **silent freeze** mid-play                   | Retry + "reconnecting…" state; integration test forces a Bunny error (T3) |
| Session 401 during play | Old device booted                                                 | "Logged out elsewhere" UI (T4)                                            |
| Watch-cap refuse        | Playback stops at cap                                             | "Watch time used up" message, not a silent stop (T4)                      |
| Token-expiry boundary   | Gap if re-mint too late                                           | Re-mint cadence < TTL; boundary E2E                                       |


## Test plan (Vitest + Playwright)

**Unit (★★★ behavior + edge + error) — the four risk units:**

- `heartbeat()` clock math: first beat (`lastBeatAt` null) · normal · `delta > MAX_INTERVAL` clamp ·
suppressed beats → playback dies in ~5min · spammed beats credit nothing. Use a mockable clock.
- Watch-cap boundary: `used < cap` allow · `used == cap` / `used > cap` refuse · `cap == null` skip.
- Single-session: new login revokes prior row · `sessionGuard()` → 401 for revoked session.
- `mintToken()` gating: active enrollment → URL · revoked → 401 · cap exhausted → refuse.

**E2E (Playwright) — 6 demo-critical flows:**

1. Login → play → watermark shows correct name/email/masked-ID.
2. Resume seeks to `lastPosition`; speed control changes rate.
3. Second-device login boots the first within ~1 beat ("open two tabs").
4. Tiny seeded cap → lockout mid-stream with a visible message.
5. Token-expiry continuity — no playback gap across a re-mint.
6. Unenrolled user → access denied.

## Full implementation plan (ordered, build-ready)

Numbered by lane (A→E + integration). Within a lane, top-to-bottom. `[P1]` blocks the demo,
`[P2]` should land same phase. Each task names files/modules and a verify step.

### Lane A — Foundation (blocks everything)

- [x] **A1 [P1]** Scaffold Next.js (App Router) + TS + Tailwind + shadcn/ui. Create feature-folder
  tree per CONTEXT §4: `features/{auth,player,video-protect,marketing,admin}`,
  `shared/{ui,db,auth,utils}`. **Skip** `site.config` harness + Docker. Verify: `npm run dev` renders a placeholder home.
- [x] **A2 [P1]** Create Supabase project; set `DATABASE_URL`. `prisma init`. Verify: `prisma db pull` connects.
- [x] **A3 [P1]** Prisma schema, real shape:
  - `User`, `Session` (Better Auth tables).
  - `Course`: `accessType('lifetime'|'duration')`, `durationDays?`, `watchTimeCapHours?`, `teacherId`.
  - `ContentNode`: `id`, `courseId`, `parentId?`, `order`, `type('container'|'lesson')`, `bunnyVideoId?`, `isPreview`, `lastPosition?` (or store resume on Enrollment).
  - `Enrollment`: `userId`, `courseId`, `watchSecondsUsed`(default 0), `watchCapSeconds?`, `expiresAt?`, `lastBeatAt?`.
  - Verify: `prisma migrate dev` applies cleanly.
- [x] **A4 [P1]** Seed: 1 admin, 2 students, 1 `Course`, a few `ContentNode`s (≥1 lesson with a real `bunnyVideoId`).
  Two enrollments: **(a)** uncapped student (normal demo), **(b)** capped student `watchCapSeconds=120` (2-min lockout demo). Verify: rows present.

### Lane B — Auth & session  ·  `features/auth`  (after A)

- [x] **B1 [P1]** Better Auth on Prisma/Postgres: email+password signup / login / logout. (Password reset deferred.)
- [x] **B2 [P1]** Single-session: on new login, revoke the user's prior `Session` row (one active session). Verify: unit test.
- [x] **B3 [P1]** `sessionGuard()` shared util — validates the session row, returns 401 on revoked. Consumed by player + heartbeat. Verify: unit test (valid / revoked→401).
- [x] **B4 [P1]** Unit tests: revocation-on-new-login, guard 401. (★★★)

### Lane C — Video-protect (long pole)  ·  `features/video-protect`  (after B3)

> **Grilled 2026-06-13** ([notes](2026-06-13-lane-c-video-protect.md)). Delivery = **direct HLS via
> hls.js** (not the iframe embed); token is **directory-scoped** (one `{token,expires}` covers
> playlist + segments); re-mint = **ref-swap via an hls.js loader**, never `video.src`. Endpoints
> take **`lessonId` only** (enrollment resolved server-side — no client `enrollmentId` IDOR).
> Tunables: `BEAT=15s`, `MAX_INTERVAL=30s`, `TTL=300s`. Transport = **route handlers** under
> `app/api/`. Mechanism lives in `video-protect`; the player page (Integration) is assembly.

- [~] **C1 [P1]** **Bunny spike** (disposable): upload one video, mint a short-TTL **directory-scoped**
  signed token, play the `.m3u8` in **hls.js** in a bare `/dev` page. Set allowed-referrer (+ `localhost`,
  see `[TODOS.md](TODOS.md)`). Output = knowledge + the pure signer + env wiring (not UI). Derisks the one hard dependency.
  > **Durable output landed (2026-06-14):** pure HMAC `signer.ts` (Bunny HMAC-SHA256 `HS256-` scheme,
  > golden-vector tested) + `BUNNY_STREAM_CDN_HOSTNAME` env wiring. **Live half still owed (human + Bunny creds):**
  > real upload, browser playtest, allowed-referrer config, and confirming the signer against a real `.m3u8`. The
  > throwaway `/dev` page was not built — the pure signer is what survives, and it's wired into C2/C3 already.
- [x] **C2 [P1]** `mintToken(lessonId)`: resolve `lessonId → ContentNode (bunnyVideoId, courseId)`; `sessionGuard`
  (401 if revoked) → `getActiveEnrollment(session.user.id, courseId)` (reason-typed refuse) → else sign a short-TTL
  directory-scoped token → return **`{ token, expires, hlsUrl }`**. (No client `enrollmentId` — IDOR.)
- [x] **C3 [P1]** `heartbeat(lessonId)` route handler — **four outcomes, ordered 401-before-credit, credit-before-cap**:
  `sessionGuard` 401 short-circuits before crediting; else `credited = min(now - lastBeatAt, MAX_INTERVAL)`
  (first beat `lastBeatAt==null` → credit 0, set `lastBeatAt`); `watchSecondsUsed += credited`; `lastBeatAt = now`;
  then if `used >= cap` (inclusive, `cap!=null`) → **refuse the re-mint** (`{ok:false, reason:'capped'}`, no token);
  else re-mint per beat (D6) → `{ok:true, token, expires}`. Verify: ★★★ unit suite.
- [x] **C4 [P1]** **Headless protection controller** (player-agnostic, in `video-protect`) + **hls.js token-loader
  factory** (appends `?token&expires` from a ref). Re-mint is **event-driven (`play`, `visibilitychange→visible`) +
  interval** — not interval-alone — so a post-TTL resume doesn't 403-stall. Exposes status
  (`ok | reconnecting | capped | loggedout`): 401 → "logged out elsewhere"; capped → "watch time used up";
  network error → retry + backoff + "reconnecting…" (never silent freeze). Consumed by Integration (`features/player`).
- [~] **C5 [P1]** Tests (**hermetic**, no live Bunny): heartbeat clock-math branches, cap boundary, mint gating,
  pure HMAC signer with a known vector (Vitest ★★★); client loop over mocked `fetch`; gap-free re-mint (E2E flow 5)
  against a **local fake HLS** (static `.m3u8` + token-checking route). Real Bunny only in the manual DP4 smoke.
  > **Vitest layer landed (2026-06-14):** 101 tests green — heartbeat branches, inclusive cap boundary, signer
  > golden vector, authorizeLesson gating, loader ref-freshness, controller four-outcome loop, event-driven beats,
  > tunable invariant. **E2E flow 5 (gap-free re-mint vs local-fake HLS) deferred to Player Integration** — it needs
  > the real `<video>`+hls.js assembly (P-lane, "after C+D"), which does not exist yet. The ref-swap *plumbing* it
  > would exercise is already unit-proven (TC4 + controller tests).

### Lane D — Watermark  ·  `features/player`  (after A, parallel to B/C)

- [ ] **D1 [P1]** Watermark overlay: absolutely-positioned DOM layer over `<video>`; shows name + email + **masked sample ID**;
  repositions every few seconds (drift); session-seeded path; identity sourced **server-side** from session (not client input).
- [ ] **D2 [P1]** **Fail-closed**: if watermark data is missing or render fails, do NOT start playback; surface an error.
- [ ] **D3 [P1]** E2E asserts overlay present with correct identity.

### Lane E — Course-site demo  ·  `features/course-site`  (after A, parallel)

> **Reframed 2026-06-09** (grill session — [notes](2026-06-09-lane-e-course-site-reframe.md)). The
> original Lane E shipped a Coursemark **marketing** page (hero/features/pricing/faq pitching the
> watermark product). That page is **built and preserved on branch `features/marketing`** (commit
> 134982c) — it is **not deleted**. It is *superseded as the Phase 1 pitch surface* by the
> **course-site demo** below: the tutor's *own* course website — a thin clickable path that lands
> in the watermarked player. The watermark stays the star: **shown (live in the player), not told
> (in copy)**. New work lives on a fresh branch **`features/course-site`** off `features/marketing`,
> in a new `features/course-site/` folder; the marketing component files are left untouched.

Four routes, one seeded course flowing through all of them. Catalog + detail are **public**; the
watch route is **gated** (`sessionGuard` + active enrollment). The original marketing-page E1 is
done; the tasks below are the reframed scope.

- [ ] **E1 [P1]** Landing `/` — plain course-site landing: hero (headline + "Browse courses" → `/courses`),
  a few featured course cards (from DB), footer. **No** watermark/pitch copy, pricing section, or FAQ
  (those stay on the preserved marketing page). Rebrand `site-nav` / `site-footer` (edit in place on this
  branch; relink to `/courses`). Tailwind/shadcn, responsive.
- [ ] **E2 [P1]** Catalog `/courses` (public) — card grid read from `Course` rows (title, description excerpt,
  `priceTHB` tag, `thumbnailUrl` or gradient placeholder). 3 seeded courses: 1 playable, 2 filler.
- [ ] **E3 [P1]** Detail `/courses/[slug]` (public) — title, description, lesson list from the course's
  `ContentNode` children (flat). Each lesson's "Start watching" → `/watch/[lessonId]`.
- [ ] **E4 [P1]** Placeholder watch `/watch/[lessonId]` (gated) — reuse the static watermark mock behind the
  **real** `sessionGuard` + enrollment gate. Three-way: logged-out → `/login`→back; enrolled → mock player;
  not-enrolled → plain "no access yet" message (no buy flow). **Swapped for the real Bunny player at the same
  route when Lane C/D integration lands** (expected merge collision — the stand-in is replaced). Proves the
  *site + flow*, not the real watermark tech.
- [ ] **E5 [P1]** Schema + seed ripple (**Lane A** files): add `Course.slug @unique`, `thumbnailUrl?`,
  `priceTHB?` (price **display-only**, inert until Phase 4) — one migration. Grow the seed 1→3 courses
  (slug/thumbnail/price each); keep both existing enrollments on the playable course. Verify: `migrate dev`
  clean, seed loads 3 courses.

Verify: responsive pass (mobile/tablet/desktop) **and** the full click-path
landing → catalog → detail → login → mock player works end-to-end. **No** variant harness (Phase 7).

### Integration — Player page  ·  `features/player`  (after C + D; sequential with D)

- [ ] **P1 [P1]** Player route gated by `sessionGuard` + active enrollment: Bunny player + watermark overlay (D) +
  speed control + heartbeat loop (C4). Unenrolled → deny/redirect.
- [ ] **P2 [P1]** Resume: persist last position, seek on load.
- [ ] **P3 [P1]** E2E suite: login→play→watermark; resume; speed; 2nd-device boot; cap lockout; token-expiry continuity; unenrolled denied.

### Grant + Deploy

- [ ] **G1 [P2]** `features/admin` — tiny admin-only server action/page: grant access = create `Enrollment(userId, courseId, watchCapSeconds?)`. Role-gated. (The "manual toggle"; pre-seed covers the demo.)
- [ ] **DP1 [P1]** Deploy to **Vercel**; env: `DATABASE_URL` (Supabase), Better Auth secret, Bunny keys.
- [ ] **DP2 [P1]** `prisma migrate deploy` + seed on the deployed DB.
- [ ] **DP3 [P1]** Set Bunny allowed-referrer to the Vercel domain (`[TODOS.md](TODOS.md)`).
- [ ] **DP4 [P1]** Live smoke test: full watch path on the real URL (login → play → watermark → resume → 2nd-device boot → cap lockout).

### Test harness (do first, alongside A)

- [ ] **TH1 [P1]** Stand up Vitest (unit) + Playwright (E2E); wire the suites referenced in B4/C5/D3/P3.

---

## Lane E eng-review (2026-06-09) — locked decisions

> `/plan-eng-review phase 1 lane e`. Scope accepted **full Lane E (E1–E5)** as-is. 8 issues raised
> across Architecture / Code Quality / Test, all resolved at the complete option. Outside voice skipped.

| #     | Decision                          | Choice                                                                                                   | Source        |
| ----- | --------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------- |
| LE-1  | Enrollment-active check           | **Shared pure `getActiveEnrollment(store,userId,courseId,now)`** in `shared/auth`, reason-typed (`none\|expired\|capped`), mirrors `validateSession`. Lane C **C2 consumes the same fn**. Watch route resolves `lessonId→courseId` first. | Arch 1        |
| LE-2  | Login redirect-back               | **Add `?returnTo=` to `/login`** with same-origin `safe()` guard (must start `/`, reject `//` + schemes). | Arch 2        |
| LE-3  | `slug` migration                  | **Three-step**: add `slug String?` unique → backfill existing rows → `ALTER … NOT NULL`. Deploy-safe on the populated DP2 DB. | Arch 3        |
| LE-4  | Watermark mock on `/watch`        | **Copy** the mock into `features/course-site/player-mock.tsx` (marketing files untouched). Feed **session identity** (real name/email), not hardcoded. Thrown away at C/D integration. | Code 4        |
| LE-5  | Rebranded nav                     | Nav = brand + **Courses (`/courses`) + Sign in (`/login`)**. Drop dead `#features`/`#pricing` anchors.    | Code 5        |
| LE-6  | `getActiveEnrollment` tests       | **Full ★★★** suite: none/expired/capped/active + boundaries (`used==cap`, `cap==null`, `expiresAt==null`, `expiresAt==now`). Injected store, offline. | Test 1        |
| LE-7  | `safe(returnTo)` tests            | **Full ★★★** attack-matrix: `//evil`, `https://evil`, `javascript:`, `/\evil`, missing-slash, null → all `/`; `/watch/x` passes. | Test 2        |
| LE-8  | Course-site E2E                   | **Add `course-site.e2e.ts`** (placeholder-level, no Bunny): full click-path + not-enrolled + filler. Proves site+flow today. | Test 3        |
| LE-9  | Login UI polish                   | **Build minimal polish in Lane E**: drop the "Auth test" heading + live session-debug box; clean sign-in card (same file already edited for `returnTo`). | Code/TODO     |

### What already exists (reuse map)

| Lane E needs              | Already in repo                                              | Verdict                                   |
| ------------------------- | ----------------------------------------------------------- | ----------------------------------------- |
| Landing shell + nav/footer | `app/page.tsx`, `marketing/{site-nav,site-footer}.tsx`     | **Reuse** — edit in place (rebrand)       |
| Watermark mock            | `HeroPlayerMock` (private in `marketing/hero.tsx:61`)        | **Copy** to course-site (LE-4)            |
| Session gate              | `sessionGuard()` (`features/auth/session-guard.server.ts`)  | **Reuse as-is** → `{session,user}`        |
| Pure-guard pattern        | `validateSession` + `session-guard.test.ts` (★★★)           | **Mirror** for `getActiveEnrollment`      |
| Enrollment-active check   | — nothing —                                                 | **Build** (LE-1)                          |
| Login redirect-back       | `/login` + `auth-form.tsx` = throwaway test panel, no `returnTo` | **Build** (LE-2/LE-9)                |
| Course/lesson/enrollment data | `Course`/`ContentNode`/`Enrollment` schema + idempotent seed (1 course) | **Extend** (LE-3, E5)         |

### NOT in scope (Lane E addendum)

Public preview-lesson route (deferred, plan §41) · password reset (Phase 3/4) · real cart/buy on the
not-enrolled branch (Phase 4) · real Bunny watermark on `/watch` (Lane C/D — placeholder replaced at the
same route) · search/categories/About page (reframe #2) · extracting a *shared* player-mock (deliberate
copy per LE-4; the placeholder is discarded at integration) · variant harness (Phase 7).

### Failure modes (Lane E codepaths)

| Codepath                          | Realistic failure                              | Test?        | Error handling                        | Silent? |
| --------------------------------- | ---------------------------------------------- | ------------ | ------------------------------------- | ------- |
| `safe(returnTo)`                  | `//evil.com` open-redirect through own login   | ✅ LE-7      | reject → `/`                          | no      |
| `getActiveEnrollment`             | off-by-one at `used==cap`; lifetime mis-expiry | ✅ LE-6      | reason-typed refuse                   | no      |
| `/watch` lesson→course resolve    | `lessonId` not found / orphan node             | ⚠️ add to E2E | 404 / "no access" message            | no      |
| DP2 `migrate deploy`              | non-null unique `slug` on populated DB → fail  | ✅ LE-3 (3-step) | migration succeeds on any DB state | **was silent→fixed** |
| Catalog/detail render             | `thumbnailUrl`/`priceTHB` null                 | ✅ E2E/unit  | gradient placeholder / no tag         | no      |

No critical gaps (no failure mode left with *no test AND no error handling AND silent*). The slug-migration
deploy failure was the one silent landmine; LE-3 closes it.

## Implementation Tasks
Synthesized from the Lane E review. Each derives from a finding above. P1 blocks the demo; P2 same branch.

- [ ] **T1 (P1, human: ~2h / CC: ~12min)** — shared/auth — Pure `getActiveEnrollment` guard + ★★★ suite
  - Surfaced by: Arch 1 + Test 1 — DRY gate shared with Lane C C2
  - Files: `web/src/shared/auth/enrollment-guard.ts`, `…/enrollment-guard.test.ts`
  - Verify: `vitest` green; branches none/expired/capped/active + boundaries
- [ ] **T2 (P1, human: ~2h / CC: ~15min)** — features/auth — `?returnTo` + same-origin `safe()` + ★★★ attack-matrix
  - Surfaced by: Arch 2 + Test 2 — E4 redirect-back; closes open-redirect
  - Files: `auth-form.tsx`, `app/login/page.tsx`, `safe-returnto.ts`, `safe-returnto.test.ts`
  - Verify: `//evil`,`https://evil`,`javascript:`,`/\evil`,null → `/`; `/watch/x` passes
- [ ] **T3 (P1, human: ~1h / CC: ~10min)** — features/auth — Login UI polish (drop test-panel chrome)
  - Surfaced by: Code/TODO — Lane E promotes `/login` to demo-critical
  - Files: `auth-form.tsx`
  - Verify: no "Auth test"/debug box on the pitch click-path
- [ ] **T4 (P1, human: ~3h / CC: ~20min)** — prisma — 3-step slug migration + thumbnail/price + seed 1→3
  - Surfaced by: Arch 3 + E5 — deploy-safe on populated DB
  - Files: `schema.prisma`, `seed.ts`, `migrations/`
  - Verify: `migrate dev` clean; re-run on a seeded DB without failure; seed loads 3 courses
- [ ] **T5 (P1, human: ~4h / CC: ~30min)** — features/course-site — E1 landing + E2 catalog + E3 detail + mock copy
  - Surfaced by: Code 4 + E1–E3 — single query per route, session identity in mock
  - Files: `features/course-site/`, `app/page.tsx`, `app/courses/page.tsx`, `app/courses/[slug]/page.tsx`
  - Verify: click-path renders; thumbnail-null→gradient; price-null→no tag; bad slug→404
- [ ] **T6 (P1, human: ~3h / CC: ~20min)** — app/watch — Gated `/watch/[lessonId]` 3-way
  - Surfaced by: E4 + Arch 1 — placeholder replaced at C/D integration
  - Files: `app/watch/[lessonId]/page.tsx`
  - Verify: logged-out→`/login?returnTo`; enrolled→mock w/ identity; not-enrolled→"no access"
- [ ] **T7 (P2, human: ~30min / CC: ~5min)** — features/marketing — Rebrand nav/footer, drop dead anchors
  - Surfaced by: Code 5 — `#features`/`#pricing` scroll to nothing on new landing
  - Files: `site-nav.tsx`, `site-footer.tsx`
  - Verify: nav = Courses + Sign in; no dead anchors
- [ ] **T8 (P1, human: ~3h / CC: ~20min)** — e2e — `course-site.e2e.ts` click-path (no Bunny)
  - Surfaced by: Test 3 — proves site+flow today
  - Files: `web/e2e/course-site.e2e.ts`
  - Verify: full path + not-enrolled + filler all green against the placeholder

### Worktree parallelization

Lane E mostly self-contains, but T1/T2/T3 land in **shared lanes** (`shared/auth`, `features/auth`) that
Lane B and Lane C also touch — coordinate those.

| Step | Modules touched              | Depends on |
| ---- | ---------------------------- | ---------- |
| T4   | `prisma/`                    | —          |
| T1   | `shared/auth/`               | —          |
| T2/T3| `features/auth/`, `app/login`| —          |
| T5   | `features/course-site/`, `app/`, `app/courses/` | T4 (slug/seed) |
| T6   | `app/watch/`                 | T1 (guard), T2 (returnTo), T4 (data) |
| T7   | `features/marketing/`        | —          |
| T8   | `web/e2e/`                   | T5, T6 (routes exist) |

- **Lane α:** T4 → T5 (course-site needs the slug/seed migration first).
- **Lane β:** T1 (independent) — but **shared with Lane C C2**, land it first so C2 inherits the tested gate.
- **Lane γ:** T2 → T3 (same file `auth-form.tsx`, sequential).
- **Lane δ:** T7 (independent).
- **Converge:** T6 waits on T1+T2+T4. T8 waits on T5+T6. Run α/β/γ/δ in parallel worktrees; merge; then T6; then T8.
- **Conflict flag:** T2 and T3 both edit `auth-form.tsx` → keep sequential. T1 lands in `shared/auth/` which Lane C will import — merge T1 before starting C2.

## Lane C eng-review (2026-06-13) — locked decisions

> `/plan-eng-review phase 1 lane c`. Scope accepted **full Lane C (C1–C5)** as-is
> (already grilled — [notes](2026-06-13-lane-c-video-protect.md)). 6 issues raised across
> Architecture / Code Quality / Test, all resolved at the complete option. Outside voice skipped
> (Codex unavailable). No critical gaps.

| #    | Decision                  | Choice                                                                                                                              | Source     |
| ---- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| CC-1 | Heartbeat core            | **Extract pure `applyHeartbeat(state, now)`** in `video-protect`; route handler is a thin adapter (guard→authorize→apply→mint). Mirrors `validateSession`/`getActiveEnrollment`, so the ★★★ clock/cap/401 branches test offline. | Arch 1     |
| CC-2 | Shared resolve+gate       | **One `authorizeLesson(store, session, lessonId)`** → `{bunnyVideoId, courseId, enrollment}` \| typed refusal. **C2 and C3 both consume it** — single-sources the IDOR-safe path (Decision 5). | Arch 2     |
| CC-3 | hls.js dependency         | **Add + version-pin `hls.js` (+types)**; load **client-only** (dynamic import / `window` guard — browser-only in Next 16 RSC); confirm import shape vs `node_modules/next/dist/docs` in C1. | Code 3     |
| CC-4 | Loader ref-freshness test | **Unit test**: overwrite the token ref → next request carries the **new** token. Deterministically kills the stale-closure re-mint bug. | Test 4     |
| CC-5 | Event-driven beat test    | **Unit test**: `play` and `visibilitychange→visible` each fire an **immediate** beat; a capped/401 resume-beat routes to those states. Guards Decision 4's post-TTL-resume 403-stall avoidance. | Test 5     |
| CC-6 | Tunable invariant test    | **Unit test**: assert `BEAT ≤ MAX_INTERVAL` and headroom `MAX_INTERVAL*2 ≤ TTL` over the real constants. A future constant edit can't silently break gap-free. | Test 6     |
| CC-7 | Phase-4 lesson→course cache | **Deferred to [TODOS.md](TODOS.md)** — heartbeat re-reads the immutable `lessonId→course` map every beat; cache only when Phase-4 concurrency arrives. | Perf       |

### Spec corrections (apply to Lane C task list, C1–C5)

- **C1:** add the `hls.js` install + version pin + client-only loading + Next-docs import-shape check (CC-3).
- **C2/C3:** both call the shared `authorizeLesson` helper (CC-2); the heartbeat handler wraps the pure `applyHeartbeat` core (CC-1) — route handler holds no clock/cap logic of its own.
- **C5:** add three tests — loader ref-freshness (CC-4), event-driven beat (CC-5), tunable invariant (CC-6) — plus orphan/non-lesson `lessonId` → typed refusal/404 (folds into `authorizeLesson`).

### What already exists (reuse map)

| Lane C needs                 | Already in repo                                              | Verdict                            |
| ---------------------------- | ----------------------------------------------------------- | ---------------------------------- |
| Session gate                 | `sessionGuard()` (`features/auth/session-guard.server.ts`)  | **Reuse as-is** → `{session,user}` |
| Enrollment-active + cap gate | `getActiveEnrollment()` (`shared/auth/enrollment-guard.ts`) | **Reuse verbatim** in C2 (inclusive cap matches heartbeat) |
| Pure-gate + injected-store test pattern | `validateSession` + `session-guard.test.ts` (★★★)| **Mirror** for `applyHeartbeat`    |
| Enrollment fields            | `lastBeatAt?`, `watchSecondsUsed`, `watchCapSeconds?`, `lastPositionSeconds` | **Reuse** — no migration |
| `ContentNode.bunnyVideoId`   | present (`String?`)                                         | **Reuse** — no migration           |
| hls.js                       | — not installed —                                           | **Add** (CC-3)                     |

### NOT in scope (Lane C addendum)

Real Bunny in CI (only the manual DP4 smoke) · re-mint cadence near-expiry optimization (Phase 4) ·
Phase-4 lesson→course cache (CC-7 / TODOS) · burned-in/forensic watermark, hardware DRM, anomaly
detection (Phase 8) · pause bookkeeping (Decision 4: no resetting `lastBeatAt` on pause) ·
per-lesson resume (flat course — one `lastPositionSeconds` per enrollment suffices).

### Failure modes (Lane C codepaths)

| Codepath                          | Realistic failure                                  | Test?              | Error handling                  | Silent? |
| --------------------------------- | -------------------------------------------------- | ------------------ | ------------------------------- | ------- |
| ref-swap loader                   | stale closure → keeps sending dead token → 403s    | ✅ CC-4 + E2E flow5 | n/a (correctness)               | was silent→fixed |
| event scheduler                   | post-TTL resume 403-stalls (no immediate beat)     | ✅ CC-5             | immediate beat on play/visible  | was silent→fixed |
| `applyHeartbeat` 401-before-credit | booted session accrues watch time                 | ✅ CC-1             | 401 short-circuits before write | no      |
| cap boundary (`used==cap`)        | off-by-one lets a capped user keep watching        | ✅ CC-1             | inclusive `>=` refuse           | no      |
| mint with misconfigured Bunny key | every segment 403s → infinite "reconnecting…"      | ⚠️ DP4 smoke only  | retry/backoff "reconnecting…"   | no (visible) |
| tunable constants drift           | TTL lowered → gap-free breaks                       | ✅ CC-6             | n/a                             | was silent→fixed |

No critical gap remains (none left with *no test AND no error handling AND silent*).

### Data flow — gap-free re-mint (ref-swap)

```
                                  heartbeat response {ok, token', expires'}
                                                │ overwrites
        ┌───────────────┐    reads EACH call ┌──▼───────────┐
        │ hls.js loader │ ─────────────────▶ │  token ref   │
        │   (xhrSetup)  │                    │ {token,exp}  │
        └──────┬────────┘                    └──────────────┘
               │ appends ?token&expires
               ▼
        GET /{videoId}/seg-N.ts ──▶ Bunny CDN  (dir-scoped token authorizes playlist + all segs)
               │
   next segment silently uses token'  —  video.src NEVER changes → no reload, no gap
```

### Implementation Tasks (Lane C)

Synthesized from this review's findings. P1 blocks the demo; P2 should land same phase.

- [x] **TC1 (P1, human: ~3h / CC: ~25min)** — `features/video-protect` — Pure `applyHeartbeat(state,now)` core + ★★★ suite; route handler = thin adapter.
  - Surfaced by: Arch CC-1 — hermetic core needs a pure fn, not logic inside the route handler.
  - Files: `heartbeat-core.ts`, `heartbeat-core.test.ts`, `app/api/video-protect/heartbeat/route.ts`
  - Verify: `vitest` green — first-beat / clamp / inclusive-cap / cap==null / 401-before-credit branches, offline.
- [x] **TC2 (P1, human: ~2h / CC: ~15min)** — `features/video-protect` — Shared `authorizeLesson` helper (C2+C3) + orphan/non-lesson test.
  - Surfaced by: Arch CC-2 — mint + heartbeat share an IDOR-safe resolve+gate prefix that could drift.
  - Files: `authorize-lesson.ts`, `authorize-lesson.test.ts`
  - Verify: returns `{bunnyVideoId,courseId,enrollment}` for active; typed refusal for none/expired/capped; 404/refusal for bad lessonId.
- [x] **TC3 (P1, human: ~1h / CC: ~10min)** — web/deps — Pin `hls.js` (+types), client-only loading, Next-docs import check in C1.
  - Surfaced by: Code CC-3 — core delivery dep unlisted + browser-only in RSC.
  - Files: `web/package.json`, `hls-loader.ts`
  - Verify: build passes; no SSR evaluation of hls.js; spike + real player use the same pinned version.
- [x] **TC4 (P1, human: ~30min / CC: ~8min)** — `features/video-protect` — Loader ref-freshness unit test.
  - Surfaced by: Test CC-4 — stale-closure is the #1 gap-free failure mode.
  - Files: `hls-loader.test.ts`
  - Verify: overwrite ref → next request carries the new token, not the old.
- [x] **TC5 (P1, human: ~1h / CC: ~12min)** — `features/video-protect` — Event-driven beat unit test (play / visibilitychange→visible).
  - Surfaced by: Test CC-5 — Decision 4 event triggers untested; only the interval was covered.
  - Files: `controller.test.ts`
  - Verify: each event fires an immediate beat; capped/401 resume-beat routes to those states, not "playing".
- [x] **TC6 (P2, human: ~15min / CC: ~5min)** — `features/video-protect` — Tunable invariant unit test.
  - Surfaced by: Test CC-6 — `BEAT≤MAX_INTERVAL≪TTL` is comment-only; a constant edit silently breaks gap-free.
  - Files: `constants.test.ts`
  - Verify: asserts `BEAT <= MAX_INTERVAL` and `MAX_INTERVAL*2 <= TTL` over the real constants.

### Worktree parallelization (Lane C)

Sequential implementation, no parallelization opportunity within the lane: C1 (spike) → C2 (mint) →
C3 (heartbeat) → C4 (controller) → C5 (tests), each building on the prior. One cross-lane pre-req:
**`shared/auth/getActiveEnrollment` (LE-1/T1) must be merged before C2** — C2 imports the tested gate.
The independent tests (CC-4/CC-5/CC-6) are written alongside their target unit, not as a separate lane.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | — |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | — | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 2 | CLEAR (PLAN) | Lane E: 8 issues; Lane C: 6 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | — |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

- **UNRESOLVED:** 0 — every issue was decided.
- **VERDICT:** ENG CLEARED (PLAN) — Lane C ready to implement. Outside voice skipped (Codex unavailable). Lane E is UI-heavy; consider `/plan-design-review` before the pitch. CEO review optional (scope unchanged).