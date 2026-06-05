# Online Course Platform — Project Context

> Living spec for a reusable **template** that sells and delivers on-demand (pre-recorded)
> video courses, in the spirit of Bioiui / SmartMathPro. Each paying client gets their own
> **fork** of this template with their chosen design and features.
>
> This document is the source of truth for *what* we're building and *why*. It captures the
> decisions made during the design/grilling session, including the reasoning and the
> trade-offs that were explicitly accepted or rejected.

---

## 1. Vision & Business Model

- Build **one template** first.
- When a client signs on: **fork** the template → enable the features they bought via config →
  apply their brand/design tokens → deploy as their own standalone website (own domain).
- Each client site is independent: its own database, its own video library, its own deploy.

**Key principle:** the *code* stays a single, uniform template across all clients (so a bugfix
or new feature flows to everyone via `git pull`); only the *configuration, theme, and
deployment* differ per fork.

---

## 2. Delivery / Template Model

| Decision | Choice | Why |
|---|---|---|
| How a client site exists | **Fork-per-client** | Own repo + own DB + own deploy + own domain. Strong data isolation, sells naturally as "your own site." Cost is operational (N deployments), accepted. |
| Feature on/off mechanism | **Runtime config flags, code stays** | All forks ship all feature code; `src/config/site.config.ts` + env flips features. Disabled features gated at module boundary (`if (config.features.pdfs) …`). Keeps every fork the SAME repo. |
| Per-client **design** | **Component-variant library + config selection** | Ship many *semantic* variants of each section (`HeroCentered` / `HeroSplit`, `PricingTable` / `PricingCards`, …); each fork picks one via `site.config`. A new look is added **upstream** as a new variant and selected — **never hand-edited in the fork** → forks never diverge, every client benefits from every variant. |
| Rejected: multi-tenant SaaS | ❌ | Avoids `tenant_id` on every row + cross-client leak risk. |
| Rejected: delete folders per fork | ❌ | Causes forks to diverge → template-wide updates become painful merges. |
| Rejected: build-time tree-shaking | ❌ (for now) | More tooling; can't toggle features without redeploy. |
| Rejected: edit components inside a fork | ❌ | The one forbidden move — it's where a fork starts to diverge and `git pull` begins to conflict. New designs always go upstream as variants. |

**The only files a fork is ever allowed to edit:** `src/config/site.config.ts` (feature flags +
variant selections + per-fork settings), one **theme-tokens** file (brand skin), and `.env`
(untracked secrets — bank account, Bunny/SlipOK keys). Everything else is upstream-owned, so
`git pull upstream main` only ever touches upstream files → no merge conflicts.

**Tokens vs variants:** a *token* = skin (color / font / radius); a *variant* = structure /
layout. Reach for a token first; add a variant only when the layout genuinely differs. The
variant library applies to the **marketing/landing surface** (hero / pricing / faq /
testimonials); functional surfaces (player, dashboard, checkout) ride on theme tokens only.

---

## 3. Tech Stack

| Layer | Choice | Notes / Why |
|---|---|---|
| **Framework** | Next.js (App Router), **unified** | One TS codebase. SSR/SSG for public SEO pages (landing/catalog); client components for player/dashboard/admin. Route handlers + server actions = the backend. Feature folders map cleanly to a modular monolith. Lowest maintenance across forks. |
| **Language** | TypeScript | One language end-to-end. |
| **Database** | PostgreSQL on **Supabase** | Managed, generous free tier per fork, strong relational integrity for payments/access. Supabase used as **DB host only**. |
| **ORM** | **Prisma** | Declarative schema = backbone of the modular monolith, generated types, clean migrations, fast onboarding. Schema split per feature. |
| **Auth** | **Better Auth** (NOT Supabase Auth) | Server-side sessions stored in OUR Postgres via Prisma → real-time single-device enforcement; no per-user fees. Supabase Auth was considered but its JWT/refresh-token model makes hard single-session enforcement awkward. |
| **Styling / UI** | **Tailwind + shadcn/ui** | Components copied into repo (we own them). Theme via CSS variables → a client's brand = one tokens file. Layout components swappable for different "designs." |
| **Email** | **Resend**, behind a `Mailer` interface | Default with great DX + React email templates; swappable to SES/SMTP per client via env. |
| **Video** | **Bunny Stream** | Token auth + direct resumable upload. (Chosen in original spec over YouTube.) |
| **Deployment** | **Host-agnostic** (Dockerized + env config) | Final host (Coolify / Vercel / Railway) chosen later. Hard constraint: no host-specific APIs in core. |

---

## 4. Architecture — Modular Monolith, Feature-Based Folders

A single deployable app (the monolith), internally carved into self-contained feature modules.
Each feature owns its UI, server logic, and data access. This structure is what makes the
config-flag feature toggling clean — each folder is a seam you switch on/off at one boundary.

```
src/
  config/            site.config.ts  (feature flags + theme tokens + per-fork settings)
  features/
    auth/            login, signup, password reset, single-device session logic
    courses/         recursive ContentNode tree, lessons, PDFs, progress tracking
    ecommerce/       catalog, cart, checkout, slip upload
    payments/        SlipOK verification + strict matching + dedupe + review queue
    player/          Bunny player, watermark overlay, speed control, resume, watch-time heartbeat
    video-protect/   token URL minting, single-device gate, cosmetic speed-bumps
    admin/           user mgmt, slip review queue, access extension, teacher mgmt
    teacher/         scoped dashboard: own course CRUD + tree builder + Bunny upload
  shared/            ui (shadcn), db (prisma client), mailer, utils, auth guards
```

**Clarification (came up in design):** "Modular Monolith + feature folders" = how code is
*organized* (structure). "Feature flags" = what happens to a feature *at runtime* in a given
fork (behavior). They are complementary layers, both in use.

---

## 5. Roles & Permissions

Three roles: **Student / Teacher / Admin.**

- **Courses have a `teacherId` owner.** Teachers manage **only their own** courses.
- **Admin** owns: payments, slip-review queue, user banning, password reset, course-access
  extension, teacher management, and all courses.
- **Teacher** owns: their course content — CRUD, recursive tree builder, Bunny upload, PDFs,
  preview flags, per-course access-policy editing.
- **Student** owns: buying, watching, progress.

**Revenue model:** **Owner keeps all revenue; teachers are staff.** No payouts, no commission,
no marketplace accounting. (All slip payments go to one bank account.) A true revenue-split
marketplace is a *future config-flagged extension*, explicitly out of scope now.

---

## 6. Course Content Model

**Recursive `ContentNode` tree** — self-referencing, teacher-defined depth.

- One `ContentNode` table: `id`, `courseId`, `parentId` (nullable), `order`, `type`.
  - `type = container` → a grouping (Section/Chapter label), arbitrary depth.
  - `type = lesson` (leaf) → one Bunny video + attached PDFs + `isPreview` flag.
- Teachers can build any shape:
  - flat `Course → Lesson`
  - `Course → Chapter → Lesson`
  - `Course → Section → Chapter → Lesson`
  - or deeper.
- **Progress %** and **resume playback** roll up recursively (Postgres recursive CTE or
  materialized path). A container's % = aggregate of its descendant lessons.
- **1–2 preview lessons** are publicly watchable (no purchase / no login required).

**Accepted complexity:** admin/teacher needs a **drag-drop tree builder**; player needs to
render an arbitrary nav tree; progress requires recursive rollups.

---

## 7. Access Policy (per-course, admin-configurable)

The admin/teacher chooses the access policy **per course**.

- **Course** carries the policy:
  - `accessType: 'lifetime' | 'duration'`
  - `durationDays?` (when `duration`)
  - `watchTimeCapHours?` (null = unlimited)
- **Enrollment** (per user+course) carries live state:
  - `expiresAt?` (computed at purchase; null = lifetime)
  - `watchSecondsUsed`
  - `watchCapSeconds?` (snapshotted from course at purchase, so later course edits don't
    retroactively punish existing buyers)
  - `lastBeatAt?` (server timestamp of the previous heartbeat — basis of the server-clock
    watch-time count; single-device lock guarantees one active playhead, so one column suffices)
- **Admin** can edit an enrollment: extend `expiresAt`, top-up / reset the watch budget; can
  also change a course's policy for *future* buyers.

**Watch-time cap cost:** requires a **player heartbeat** (~every 15–30s of *real* playback)
that accumulates watched seconds server-side, then locks when the budget is exhausted.
Lifetime / duration policies are nearly free by comparison.

**Counting is server-clock + clamp (the server is the only authority; client-reported seconds
are never trusted).** The player POSTs a heartbeat only while `video.playing &&
visibilityState === 'visible'`. Per beat the server does:

```
now = serverClock(); delta = now - enrollment.lastBeatAt
credited = min(delta, MAX_INTERVAL)        // e.g. 30s clamp
watchSecondsUsed += credited; lastBeatAt = now
if watchSecondsUsed >= watchCapSeconds: refuse the next token re-mint → playback stops
```

The `min(delta, MAX_INTERVAL)` clamp resolves every edge case at once: pause/close = lose ≤1
interval (fair); **suppressing beats to dodge the cap = no token re-mint = playback dies in
~5 min (the cheat punishes itself)**; under-reporting is impossible (server clock); spamming
beats gains nothing (credit is wall-clock, not beat-count).

---

## 8. Single-Device Lock

- **Policy is a config value.** Default = **`latestWins` (unlimited switching)**: newest login
  boots the previous session. This only prevents *simultaneous* use, not sequential sharing.
- Optional `cooldownDays` (e.g. 1 switch / 7 days) for stricter clients later.
- **Anti-sharing strategy:** the **watch-time cap** is the real lever (a shared account burns
  its hour budget twice as fast and locks early); the device lock just stops concurrent
  streaming. The two features rescue each other.
- Implemented via Better Auth's session table — one active session per user; new login revokes
  the prior session.
- **How the old device is booted — no realtime infra.** Revocation hits the DB immediately, but
  the old device only learns on its *next* authenticated request; during playback that request is
  the watch-time **heartbeat**. Dead session → 401 → client shows "logged out elsewhere". Worst
  case a booted device keeps playing already-buffered video for ~one heartbeat (~30s). Accepted:
  the lock only needs to stop *concurrent* streaming, and the watch-time cap is the real
  anti-share lever. No SSE/websocket/polling is added to the stack; near-instant push = M5 option.

**Rejected (this round):** hard lock + admin-only reset (too much support burden — every
new-phone user would email support); a realtime channel just to boot the old device faster.

---

## 9. E-Commerce & Payments

### Cart / checkout
- **Multi-item cart, one slip.** `Order → many OrderItems`. One bank transfer pays the order
  total; on approval, access is granted to **all** items in the order.

### Slip verification
- **Single provider: SlipOK** (default; lives inside `payments/` module so a future swap to
  EasySlip is a localized change, not a full interface abstraction).

### Auto-approval — **strict match + flag-for-review fallback**
Auto-**approve** only when ALL of these hold:
1. slip amount **== order total**
2. receiver **== configured bank account** (per-fork config)
3. transaction ref **never used before** (deduped against a used-ref table)
4. timestamp **within N hours** (stale-slip window; value TBD)

Any mismatch → order set to **`pending_review`** in the **admin review queue** (NOT
auto-rejected). Result: ~99% fully automatic; weird-but-valid cases queue for a human rather
than wrongly granting access or blocking a paying customer.

**Reality check accepted:** the spec said "no admin review required," but a tiny review queue
is required as a safety net for edge cases. Fake/edited slips are largely covered *because*
SlipOK validates against the bank.

---

## 10. Video Protection — Philosophy: **Deterrence + Traceability**

**Hard truth accepted:** perfect protection is impossible. Screen recording (OBS / phone
camera) defeats everything; video bytes must reach the browser; "disable inspect element /
right-click / F12" is trivially bypassed (cosmetic theater).

**In scope (things that actually work):**
- ✅ **Bunny token URLs — SESSION-bound (not IP-bound), short TTL (~5 min), re-minted via the
  heartbeat** as playback continues. A stolen URL dies in minutes; switching networks
  (wifi↔cellular) never breaks playback. *(Exact-IP binding rejected — it boots mobile users on
  every network change.)*
- ✅ **Single-device lock** (see §8).
- ✅ **Moving CSS-overlay watermark — student name + email + masked citizen-ID** (e.g.
  `1-2345-xxxxx-67-8`). The overlay **drifts/repositions every few seconds** to defeat
  fixed-corner cropping, and is **session-seeded** (per-session path) for a weak fingerprint. It
  doesn't prevent capture but makes any leak **traceable to the buyer** — the real deterrent
  (what Bioiui / SmartMathPro lean on).
  - **Citizen-ID:** collected at **checkout** (not signup), **stored full + encrypted at rest**,
    **displayed masked**. Full traceability (we hold the mapping) without a leaked recording
    broadcasting the victim's full national ID. **PDPA obligations accepted** (consent at
    capture, encryption, restricted access — sensitive personal data).
- ✅ **Bunny domain/referrer lock** — video only plays from our domain (no off-site embedding).
- ✅ `controlsList="nodownload noremoteplayback"` + `disablePictureInPicture` — removes the
  browser's built-in download/cast buttons (~free; kills the lazy click, not a pro).
- ✅ **Pre-play notice:** "This video is watermarked with your name and ID; sharing is a crime."
  (psychology; works on the honest majority).
- ✅ Baseline (free via Bunny): **HLS segmented delivery** — no single MP4 to "Save as".
- ⚠️ Cheap cosmetic speed-bumps (right-click / devtools disable) — understood to be theater,
  **explicitly rejected** (along with blur-on-tab and "screenshot detection").

**No hardware DRM in M1.** Widevine/FairPlay = higher Bunny tier + player complexity (license
servers, EME, browser-compat) and is *still* 100% defeated by screen recording → it doesn't
change the picture. Revisit only in the M5 hardening pass.

**DEFERRED to the M5 dedicated session** (user will revisit and add/remove):
- **Burned-in watermark transcode** (per-viewer; Bunny doesn't do it cheaply). Safe to defer —
  the overlay is a DOM layer over `<video>`, independent of the player foundation, so burned-in
  is a pure later addition with no rework.
- **Forensic / invisible (steganographic) watermarking** — survives screen-recording; the gold
  standard for traceability, but enterprise-grade/expensive.
- **Anomaly detection** (flag accounts watching 18h/day or from 5 countries) — reuses the
  heartbeat data we already collect; belongs in the M3 admin tooling.
- Hardware DRM, devtools-detection aggressiveness.

---

## 11. Video Upload Flow

- **Direct browser → Bunny, resumable (tus).**
  1. Server calls Bunny API to create the video object + a short-lived signed upload credential.
  2. Browser uploads the file **directly** to Bunny (resumable, survives flaky connections).
  3. Store the returned Bunny `videoId` on the lesson node.
- Server never touches the bytes → no bandwidth cost, no serverless body-size limits.

---

## 12. Other Features (from original spec, mapped)

- **Adjustable playback speed** → player feature.
- **Fully responsive (mobile / tablet / desktop)** → Tailwind responsive QA across the watch path.
- **Forgot password** → Better Auth + Resend (`Mailer`).
- **"Payment approved" notification + receipt** → Resend email on auto-approval.
- **Customer-focused landing page + course catalog** → SSR/SSG public pages (SEO).
- **Admin: upload videos & organize sections** → teacher tree builder + Bunny upload.
- **Admin: user management** → ban, reset password, extend access (admin only).

---

## 13. Build Sequence

**Milestone 1 — Core watch-path vertical slice (derisk first).**
One real flow working end-to-end, everything else stubbed/minimal:
signup/login (+ single-device) → view a course → add to cart → checkout → upload slip →
SlipOK auto-approve (strict match) → watch a Bunny video with token URL + name/email watermark
+ speed control + resume. No theming polish, no multi-teacher UI yet.

Recommended internal order:
1. Scaffold: Next.js + TS + Tailwind/shadcn + Prisma + Better Auth + `site.config.ts` flag
   harness + Dockerfile + env schema.
2. Auth: signup / login / reset + single-device enforcement.
3. Courses (minimal): recursive `ContentNode` schema, one seeded course; catalog + detail page;
   preview-lesson playback.
4. Ecommerce: cart + checkout + slip upload.
5. Payments: SlipOK adapter + strict matcher + dedupe + enrollment granting + review-queue stub.
6. Player + video-protect: token URL minting, player, watermark overlay, speed, resume,
   watch-time heartbeat.

**Milestone 2 — Teacher/admin content tooling:** teacher dashboard, drag-drop tree builder,
direct Bunny upload, PDF attachments, preview flags, per-course access-policy editor.

**Milestone 3 — Admin operations:** slip review queue UI, user management (ban, reset password,
extend access), teacher management, order/enrollment views.

**Milestone 4 — Template-ization & polish:** theming tokens system, full feature-flag gating
across all modules, responsive QA, per-fork config docs, git upstream/update workflow for forks.

**Milestone 5 — Video protection deep dive** (the deferred session): overlay vs burned-in
watermark, devtools/IP-binding hardening, revisit protection scope.

---

## 14. Open / Deferred Items

- ~~**Watermark technique** (overlay vs burned-in)~~ — **RESOLVED:** moving CSS overlay for M1;
  burned-in deferred to M5 (see §10).
- ~~**Git update workflow** (how forks track the template upstream)~~ — **RESOLVED:** disciplined
  fork + component-variant library; only `site.config.ts` / theme-tokens / `.env` are fork-edited
  (see §2).
- ~~**Token binding** (session vs IP)~~ — **RESOLVED:** session-bound + short-TTL re-mint (§10).
- **Slip provider default** — SlipOK assumed; confirm vs EasySlip.
- **Hosting platform** — final choice deferred; app stays host-agnostic.
- **Tunable values** — watch-time heartbeat interval (N seconds) + `MAX_INTERVAL` clamp; token
  TTL (~5 min); stale-slip window (N hours); optional device-switch `cooldownDays`.

**Deliberately deferred to implementation (not open questions — localized, decide in-flow):**
SlipOK receiver-matching against masked slip data, slip-capture UX (image vs QR payload),
progress rollup (recursive CTE vs materialized path). These are single-module calls whose best
answer depends on concrete API behavior available only at build time.

---

## 15. Verification Strategy

- **Milestone 1 e2e:** create a test user → buy a seeded course with a real/sandbox SlipOK slip
  → confirm auto-approval grants enrollment → submit a duplicate-ref slip and confirm it's
  rejected → watch the video; verify token URL expiry, watermark shows correct name/email,
  resume works, and a second-device login boots the first session.
- **Unit tests** on the highest-risk units: the **slip matcher**
  (amount / receiver / ref / timestamp edge cases) and the **single-device session** logic.
- **Manual responsive pass** (mobile / tablet / desktop) on the watch path.
