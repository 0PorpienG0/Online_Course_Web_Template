---
Title: M1 Watch-Path PRD
Updated: 2026-06-05
Sources: PRD-01 Core Watch-Path Vertical Slice (Milestone 1); CONTEXT.md §13 (living spec)
Raw: [PRD-01](../../raw/docs/PRD-01-core-watch-path.md); [CONTEXT.md](../../raw/CONTEXT.md)
---

# M1 Watch-Path PRD

> **❌ SUPERSEDED — 2026-07-01 pivot.** See [Pivot — Secure Learning System & Native Delivery](pivot-secure-learning-system.md). This PRD's spine was the **commerce watch-path** (signup→browse→cart→checkout→slip→auto-approve→watch), which the pivot removes. The surviving half (login→course→watch, protected video, heartbeat) lives on under the pivot's access model. Retained for history.

The first end-to-end deliverable of the platform: **one real user flow working fully, everything
else stubbed**, to prove the two riskiest pieces — automated slip payments and protected video —
early. In the gated [Roadmap & Phases](roadmap-and-phases.md), this slice is realized by **Phase
4** (with a watermarked-player subset shipped earlier in Phase 1 as the wedge demo).

## Problem & solution

A course creator wants to sell pre-recorded video courses and have students pay and watch
immediately, without manually checking each payment. The slice takes a brand-new visitor all the
way through: **sign up / log in (single-device) → browse catalog → view a course (free preview
lesson) → add to cart → checkout → upload a payment slip → SlipOK auto-verifies & approves against
strict matching → instant enrollment → watch Bunny video** with short-lived token URLs, a dynamic
name+email watermark, adjustable speed, and resume. Edge-case slips queue for review rather than
being wrongly approved or rejected. Minimal seed content, no design polish.

## User-story groups (36 stories)

- **Accounts & single-device access** — signup, login, password reset; session bound to one
  device, newest login takes over with a clear "logged out elsewhere" message.
- **Browsing & previews** — landing page, catalog, course-detail (sections/lessons), 1–2 free
  preview lessons clearly marked, watchable without login.
- **Cart & checkout** — multi-course cart, visible total, checkout shows bank account + exact
  amount, slip upload with immediate "being checked" feedback.
- **Automatic payment approval** — auto-approve on full match; enroll in every course in the
  order; confirmation email; reused ref rejected; wrong amount/receiver/stale → review, not
  hard-reject.
- **Learning & playback** — my-courses, structured nav, play lesson, expiring URLs, name+email
  watermark, speed control, resume, completion % with recursive rollup, watch-time cap, expiry
  message, responsive on mobile/tablet/desktop.

## Modules in this slice

`auth`, `courses`, `ecommerce`, `payments`, `player` + `video-protect`, `shared` — built on the
stack and folder structure in [Template Architecture](template-architecture.md).

## Key interfaces / contracts

- **`SlipVerifier`** — uploaded slip → `{ amountTHB, receiverAccount, transactionRef,
  transferredAt }` or failure; SlipOK-only here. See
  [Payments & Slip Verification](payments-and-slip-verification.md).
- **`Mailer`** — `sendPasswordReset`, `sendPaymentApproved`; Resend impl, swappable per fork.
- **Bunny token minter** — `{ bunnyVideoId, userId, ttl }` → a signed, time-bounded playback URL.
- **Single-device session service** — on login, revoke all other active sessions (default
  `latestWins`). See [Video Protection & Watermark](video-protection-and-watermark.md).

## Schema (indicative new tables)

`User` (+ `citizenIdEncrypted?`, captured at checkout, encrypted, displayed masked), `Session`
(Better Auth), `Course` (`accessType`, `durationDays?`, `watchTimeCapHours?`, `price`,
`teacherId`), `ContentNode` (`courseId`, `parentId?`, `order`, `type`, `bunnyVideoId?`,
`isPreview`), `Pdf`, `Enrollment` (`expiresAt?`, `watchSecondsUsed`, `watchCapSeconds?`,
`lastBeatAt?`), `LessonProgress` (`positionSeconds`, `completed`), `Order`, `OrderItem`,
`UsedTransactionRef`. Access policy is per-course and **snapshotted onto Enrollment at purchase**;
progress rolls up via a recursive CTE. Full model in
[Course Content & Access Model](course-content-and-access-model.md).

## Testing strategy

Assert **external behavior through the highest seam** — drive flows through route handlers /
server actions and the public UI; never assert on private functions, Prisma call shapes, or React
internals. Third parties (SlipOK, Bunny, Resend) are crossed only through their interfaces,
replaced by fakes returning canned data.

- **`payments` matcher (unit, highest value):** all branches → approved / pending_review /
  rejected, dedupe by replaying a ref.
- **Single-device session (integration):** login on device A then B; A revoked, B active.
- **Bunny token minter (unit):** URLs signed and expire at the configured TTL, without contacting Bunny.
- **Progress rollup (unit):** small ContentNode tree, mark lessons complete, assert recursive %.
- **Watch-path E2E (Playwright):** signup → preview plays → cart → checkout → matching slip →
  auto-approved → enrolled → lesson opens with token URL + correct-name watermark + working speed
  → reload resumes. A second E2E covers duplicate-ref rejection and mismatch → pending-review.

These establish the greenfield patterns (provider-interface fakes + route-handler/server-action
tests + a Playwright happy-path) that later milestones follow.

## Out of scope

Teacher dashboard / tree builder / Bunny upload UI / PDF mgmt (M2 → Phase 5); admin review-queue
UI / user mgmt / teacher mgmt (M3 → Phase 6, though the `pending_review` state + enrollment fields
exist here); theming tokens, full flag gating, fork/upstream workflow (M4 → Phase 7); protection
hardening — burned-in/forensic watermark, devtools speed-bumps, aggressive IP-binding (M5 → Phase
8); marketplace / revenue-split / payouts (never in core); EasySlip; i18n; coupons; refunds.

## Open items affecting M1

Tune `slipMaxAgeHours`, the heartbeat interval + `MAX_INTERVAL` clamp, and the token TTL (~5 min);
confirm SlipOK as launch provider. *(Watermark technique and token-binding are resolved — see
[Video Protection & Watermark](video-protection-and-watermark.md).)* Each client deployment is a
fork with its own Supabase DB, Bunny library, SlipOK account, and bank receiver — all via env; the
app stays host-agnostic.

> **Note from the source:** the PRD could not be published to an issue tracker — at the time the
> project was not yet a git repo and no tracker/triage vocabulary was configured.

## See Also

- [Roadmap & Phases](roadmap-and-phases.md) — how this slice maps onto Phases 1 and 4.
- [Payments & Slip Verification](payments-and-slip-verification.md) — the slip matcher detail.
- [Course Content & Access Model](course-content-and-access-model.md) — schema + access policy.
- [Video Protection & Watermark](video-protection-and-watermark.md) — protection scope in the slice.
- [Template Architecture](template-architecture.md) — the stack and module layout.
