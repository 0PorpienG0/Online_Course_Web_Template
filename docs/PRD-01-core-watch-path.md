# PRD-01 — Core Watch-Path Vertical Slice (Milestone 1)

> **Scope:** the first end-to-end deliverable of the Online Course Platform template — one
> real user flow working fully, with everything else stubbed. Proves the riskiest pieces
> (slip payments + video protection) early. Later milestones (teacher/admin tooling, admin
> ops, theming/template-ization, video-protection hardening) are **out of scope** and will get
> their own PRDs. See `CONTEXT.md` for the full project context.

## Problem Statement

A course creator wants to sell pre-recorded video courses online and have students pay and
start watching immediately, without the creator manually checking each payment. Students, in
turn, want to buy a course, pay by the familiar Thai bank-transfer-slip method, and get
instant access to protected video content they can resume across sessions. Today there is no
software to do this — the platform doesn't exist yet, and the highest-risk parts (trusting an
automated payment-slip check, and serving access-controlled video) are unproven.

## Solution

A single working slice of the platform that takes a brand-new visitor all the way through:
sign up / log in (bound to a single device) → browse the catalog → view a course (with a free
preview lesson) → add it to the cart → check out → upload a payment slip → have the slip
**automatically verified and approved** by SlipOK against strict matching rules → be enrolled
instantly → and **watch the course videos** through Bunny Stream with short-lived token URLs, a
dynamic name+email watermark, adjustable playback speed, and resume-from-where-you-left-off.
Edge-case slips that don't cleanly match are queued for review rather than wrongly approved or
rejected. This slice deliberately uses minimal seed content and no design polish.

## User Stories

**Accounts & single-device access**
1. As a visitor, I want to sign up with email and password, so that I can buy and watch courses.
2. As a visitor, I want to log in, so that I can reach my purchased courses.
3. As a user who forgot my password, I want to request a reset email and set a new password, so that I can regain access.
4. As a student, I want my session to be bound to one device at a time, so that my account isn't trivially shared.
5. As a student logging in on a new device, I want the newest login to take over and log the old device out, so that I can switch devices (phone, laptop) without contacting support.
6. As a student, I want a clear message when my session was ended by a login elsewhere, so that I understand why I was logged out.

**Browsing & previews**
7. As a visitor, I want a landing page that explains the offering, so that I understand what I can buy.
8. As a visitor, I want a course catalog page, so that I can see available courses and prices.
9. As a visitor, I want a course detail page showing its structure (sections/lessons), so that I know what I'm buying.
10. As a visitor, I want to watch 1–2 free preview lessons without logging in or paying, so that I can evaluate the course first.
11. As a visitor, I want preview lessons clearly marked, so that I know which content is free.

**Cart & checkout**
12. As a student, I want to add a course to my cart, so that I can buy it.
13. As a student, I want to add multiple courses to one cart, so that I can buy a bundle in a single transfer.
14. As a student, I want to see my cart total, so that I know the exact amount to transfer.
15. As a student, I want to start checkout and see the bank account + exact amount to pay, so that I can make the transfer.
16. As a student, I want to upload my payment slip image after transferring, so that the system can verify it.
17. As a student, I want immediate feedback that my slip is being checked, so that I'm not left wondering.

**Automatic payment approval**
18. As a student, I want my slip auto-approved when the amount, receiver, transaction reference, and timestamp all match, so that I get access instantly without waiting for a human.
19. As a student who paid correctly, I want to be enrolled in every course in the order the moment my slip is approved, so that I can start watching immediately.
20. As a student, I want a confirmation email when my payment is approved, so that I have a record and know I'm in.
21. As the business, I want a slip whose transaction reference was already used to be rejected, so that one slip can't unlock multiple orders.
22. As the business, I want a slip with the wrong amount, wrong receiver, or a stale timestamp to be flagged for review rather than auto-approved, so that I don't grant access incorrectly.
23. As the business, I want mismatched slips placed in a pending-review state (not hard-rejected), so that a legitimate-but-odd payment isn't lost and a human can resolve it.

**Learning & playback**
24. As a student, I want to see the courses I've purchased, so that I can start or continue them.
25. As a student, I want the course's lessons organized in their section/chapter structure, so that I can navigate the material.
26. As a student, I want to play a lesson video, so that I can learn.
27. As a student, I want video URLs that expire, so that links I share won't keep working (and so my access is protected).
28. As a student, I want a watermark showing my name and email over the video, so that... (from the business's view, leaks are traceable to me).
29. As the business, I want a dynamic name+email watermark on every protected video, so that any leaked recording is traceable to the buyer.
30. As a student, I want to adjust playback speed, so that I can learn at my own pace.
31. As a student, I want the player to remember where I stopped and resume there, so that I don't lose my place.
32. As a student, I want to see my completion percentage for a course, so that I know my progress.
33. As a student, I want progress to roll up across sections, so that the percentage reflects the whole course.
34. As a student on a course with a watch-time cap, I want my watched time tracked, so that the cap is enforced fairly.
35. As a student on a course with an access-expiry, I want to be told when my access has expired, so that I understand why I can no longer watch.
36. As a student, I want the watch experience to work on mobile, tablet, and desktop, so that I can learn anywhere.

## Implementation Decisions

**Stack & architecture** (per `CONTEXT.md`): Next.js App Router (unified, TypeScript), Postgres
on Supabase (DB host only), Prisma ORM, Better Auth (server-side sessions), Tailwind + shadcn/ui,
Resend behind a `Mailer` interface, Bunny Stream. Modular monolith with feature-based folders
under `src/features/*` plus `src/config/site.config.ts` for feature flags.

**Modules built in this slice:**
- `auth` — email/password signup, login, password reset; single-device session enforcement on top of Better Auth's session store.
- `courses` — recursive `ContentNode` model; catalog + course-detail read paths; preview-lesson gating; progress tracking + recursive rollup.
- `ecommerce` — multi-item cart; `Order`/`OrderItem`; checkout that presents receiver account + total and accepts a slip upload.
- `payments` — `SlipVerifier` interface with a **SlipOK** adapter; strict matcher; used-reference dedupe; enrollment-granting on approval; pending-review state for mismatches (queue UI itself is Milestone 3, but the state + transition exist here).
- `player` + `video-protect` — Bunny token-URL minting; player with watermark overlay, speed control, resume; watch-time heartbeat.
- `shared` — Prisma client, `Mailer` (Resend), auth guards, shadcn UI primitives.

**Key interfaces / contracts:**
- `SlipVerifier` — input: uploaded slip (image or QR payload); output: normalized
  `{ amountTHB, receiverAccount, transactionRef, transferredAt }` or a verification failure.
  SlipOK is the only implementation in this slice; lives inside `payments/` for localized swap.
- `Mailer` — `sendPasswordReset`, `sendPaymentApproved`; Resend implementation; swappable per fork via env.
- Bunny token minter — input: `{ bunnyVideoId, userId, ttl }`; output: a signed, time-bounded playback URL. Bunny upload client mints a short-lived direct-upload credential (used in M2, interface defined here).
- Single-device session service — on successful login, revoke all other active sessions for that user (default policy `latestWins`, configurable via `site.config`).

**Auto-approval rule (state machine):** an `Order` moves `pending_payment → (slip uploaded) → verifying`. From `verifying`:
- → `approved` **iff** `amount == order.total` **and** `receiverAccount == config.bankAccount` **and** `transactionRef` not in used-ref table **and** `transferredAt` within `config.slipMaxAgeHours`. On approval: record the used ref, create `Enrollment` rows for every `OrderItem`, send `paymentApproved` email.
- → `pending_review` on any mismatch (NOT `rejected`).
- → `rejected` only when SlipOK reports the slip is not a valid verified transfer.

**Schema (new tables, indicative):** `User` (+ `citizenIdEncrypted?` — captured at checkout,
encrypted at rest, displayed masked), `Session` (Better Auth), `Course`
(`accessType`, `durationDays?`, `watchTimeCapHours?`, `price`, `teacherId`), `ContentNode`
(`courseId`, `parentId?`, `order`, `type: container|lesson`, `bunnyVideoId?`, `isPreview`),
`Pdf` (attached to lesson nodes), `Enrollment` (`userId`, `courseId`, `expiresAt?`,
`watchSecondsUsed`, `watchCapSeconds?`, `lastBeatAt?`), `LessonProgress` (`userId`, `nodeId`,
`positionSeconds`, `completed`), `Order`, `OrderItem`, `UsedTransactionRef`.

**Access policy** is per-course and snapshotted onto `Enrollment` at purchase
(`watchCapSeconds`, `expiresAt`) so later course edits don't retroactively affect existing buyers.

**Progress** rolls up via a Postgres recursive CTE (or materialized path) over `ContentNode`.

**Watch-time cap** enforced **server-clock**: the heartbeat (~15–30s, sent only while actually
playing) advances `Enrollment.watchSecondsUsed` by `min(now − lastBeatAt, MAX_INTERVAL)` — the
server is the sole authority, client-reported seconds are never trusted. The same heartbeat
endpoint does three jobs at once: advance the cap, re-mint the ~5-min Bunny token (refused when
the cap is exhausted → playback stops), and detect a revoked session → boot the old device.
See `CONTEXT.md §7`/§8.

**Video protection in this slice:** **session-bound** Bunny token URLs with a short (~5-min) TTL
**re-minted via the heartbeat** (not IP-bound — that breaks mobile network switches) + a **moving
CSS-overlay** watermark showing **name + email + masked citizen-ID** (session-seeded path to
defeat cropping). Plus the cheap wins: Bunny domain/referrer lock, `controlsList="nodownload
noremoteplayback"` + `disablePictureInPicture`, and a pre-play "watermarked, sharing is a crime"
notice. **No hardware DRM.** Burned-in watermark, forensic watermarking, and devtools/right-click
speed-bumps are deferred (Milestone 5). See `CONTEXT.md §10` for the full rationale.

## Testing Decisions

**What makes a good test here:** assert *external behavior* through the highest seam, not
internals. Drive flows through route handlers / server actions and the public UI; never assert
on private functions, Prisma call shapes, or React component internals. Third-party providers
(SlipOK, Bunny, Resend) are crossed only through their interfaces, replaced by fakes returning
canned data — so tests are deterministic and assert *our* logic.

**Modules / seams tested:**
- **`payments` matcher (unit, highest value):** feed the `SlipVerifier` fake canned
  `{amount, receiver, ref, transferredAt}` and assert the order transitions correctly across all
  branches — exact match → `approved` (+ enrollments created + email sent via `Mailer` fake);
  wrong amount / wrong receiver / stale timestamp → `pending_review`; reused ref → rejected;
  invalid slip → `rejected`. Dedupe is asserted by replaying the same ref twice.
- **Single-device session (integration):** log in user on "device A", then "device B"; assert
  A's session is revoked and B's is active.
- **Bunny token minter (unit):** assert minted URLs are correctly signed and expire at the
  configured TTL, without contacting Bunny.
- **Progress rollup (unit):** build a small `ContentNode` tree, mark some lessons complete,
  assert the recursive percentage.
- **Watch-path E2E (Playwright):** signup → browse → preview-lesson plays → add to cart →
  checkout → upload slip (SlipOK fake returns a matching transfer) → auto-approved → enrolled →
  open lesson → token URL present, watermark shows the user's name/email, speed control works,
  reload resumes position. A second E2E covers the duplicate-ref rejection and the
  mismatch → pending-review paths. Bunny playback and SlipOK are stubbed at their interfaces.

**Prior art:** none yet — this is the greenfield project, so these tests establish the patterns
(provider-interface fakes + route-handler/server-action tests + a Playwright happy-path) that
later milestones will follow.

## Out of Scope

- Teacher dashboard, drag-drop tree builder, direct Bunny upload UI, PDF management UI
  (Milestone 2).
- Admin slip-review queue UI, user management (ban / reset / extend access), teacher management
  (Milestone 3). *Note: the `pending_review` order state and enrollment fields exist in M1; only
  the management UIs are deferred.*
- Theming token system, full feature-flag gating across all modules, per-fork config docs, the
  fork/upstream git update workflow (Milestone 4).
- Video-protection hardening: burned-in watermark, devtools/right-click speed-bumps, aggressive
  IP-binding, forensic watermarking (Milestone 5).
- Marketplace / revenue-split / teacher payouts (explicitly never in template core).
- EasySlip provider (SlipOK only for now).
- Multi-language / i18n, coupons/discounts, refunds.

## Further Notes

- This PRD could not be published to an issue tracker: the project is not a git repo and no
  tracker / triage vocabulary is configured. Run `/setup-matt-pocock-skills` to enable
  publishing, then this can be pushed with the `ready-for-agent` label.
- **Open items affecting M1:** tune `slipMaxAgeHours`, the heartbeat interval + `MAX_INTERVAL`
  clamp, and the token TTL (~5 min); confirm SlipOK as the launch provider. *(Watermark
  technique and token-binding are now resolved — see `CONTEXT.md §10`.)*
- Each client deployment is a fork with its own Supabase DB, Bunny library, SlipOK account, and
  bank receiver account — all supplied via environment variables; the app stays host-agnostic.
