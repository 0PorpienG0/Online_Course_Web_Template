---
Title: Payments & Slip Verification
Updated: 2026-06-05
Sources: CONTEXT.md §9 (living spec); PRD-01 payments module + state machine
Raw: [CONTEXT.md](../../raw/CONTEXT.md); [PRD-01](../../raw/docs/PRD-01-core-watch-path.md)
---

# Payments & Slip Verification

> **❌ SUPERSEDED — 2026-07-01 pivot.** See [Pivot — Secure Learning System & Native Delivery](pivot-secure-learning-system.md). **Commerce is dropped entirely** — no cart, checkout, slip upload, or SlipOK verification. Clients keep their own existing sales channel; access is granted by admin (codes/CSV). This article is retained for history only; the code is archived off `main`.

Thai bank-transfer-slip payments, verified automatically against the bank via **SlipOK**, with a
small human review queue as a safety net. Trusting an automated slip check is one of the two
highest-risk parts of the project (the other being video protection) — which is why it is
validated early. This module is deferred to **Phase 4** (the productized watch path); pilot #1
takes payment by hand. See [Roadmap & Phases](roadmap-and-phases.md).

## Cart / checkout

**Multi-item cart, one slip.** `Order → many OrderItems`. One bank transfer pays the order total;
on approval, access is granted to **all** items in the order. Checkout presents the receiver bank
account + exact total, then accepts a slip upload.

## Slip verification provider

**Single provider: SlipOK** (default). It lives *inside* the `payments/` module so a future swap
to EasySlip is a localized change, not a full interface abstraction. The contract is a
`SlipVerifier` — input: an uploaded slip (image or QR payload); output: a normalized
`{ amountTHB, receiverAccount, transactionRef, transferredAt }` or a verification failure. SlipOK
is the only implementation in the first slice.

## Auto-approval — strict match + flag-for-review fallback

Auto-**approve** only when ALL of these hold:

1. slip amount **== order total**
2. receiver **== configured bank account** (per-fork config)
3. transaction ref **never used before** (deduped against a used-ref table)
4. timestamp **within N hours** (stale-slip window, `config.slipMaxAgeHours`; value TBD)

Any mismatch → order set to **`pending_review`** in the admin review queue (**NOT**
auto-rejected). Result: ~99% fully automatic; weird-but-valid cases queue for a human rather than
wrongly granting access or blocking a paying customer.

**Reality check accepted:** the original spec said "no admin review required," but a tiny review
queue is required as a safety net for edge cases. Fake/edited slips are largely covered *because*
SlipOK validates against the bank.

## Order state machine (PRD-01)

An `Order` moves `pending_payment → (slip uploaded) → verifying`. From `verifying`:

- **→ `approved`** iff amount == total AND receiver == `config.bankAccount` AND ref not in the
  used-ref table AND `transferredAt` within `config.slipMaxAgeHours`. On approval: record the used
  ref, create **[Enrollment](course-content-and-access-model.md)** rows for every `OrderItem`, and
  send the `paymentApproved` email via the `Mailer` (Resend).
- **→ `pending_review`** on any mismatch (NOT `rejected`).
- **→ `rejected`** only when SlipOK reports the slip is not a valid verified transfer.

The `pending_review` state and enrollment fields **exist in M1**; only the review-queue
*management UI* is deferred to **Phase 6** ([Roadmap & Phases](roadmap-and-phases.md)).

## Highest-value test: the matcher

The slip matcher is the highest-value unit to test (with the single-device session logic). Feed
the `SlipVerifier` fake canned `{amount, receiver, ref, transferredAt}` and assert the order
transitions across every branch: exact match → `approved` (+ enrollments created + email sent via
a `Mailer` fake); wrong amount / wrong receiver / stale timestamp → `pending_review`; reused ref →
rejected (asserted by replaying the same ref twice); invalid slip → `rejected`. Detail in the
[M1 Watch-Path PRD](m1-watch-path-prd.md).

## Open / deferred

- **Provider default** — SlipOK assumed; confirm vs EasySlip before launch.
- **Tunable** — `slipMaxAgeHours` (stale-slip window).
- **Decided in-flow** — SlipOK receiver-matching against masked slip data, and slip-capture UX
  (image vs QR payload) — localized calls whose best answer depends on concrete API behavior.

## See Also

- [Course Content & Access Model](course-content-and-access-model.md) — the Enrollment created on approval.
- [Template Architecture](template-architecture.md) — the `payments/` and `ecommerce/` modules.
- [M1 Watch-Path PRD](m1-watch-path-prd.md) — the full slice and its tests.
- [Roadmap & Phases](roadmap-and-phases.md) — Phase 4 (productize) and Phase 6 (review-queue UI).
