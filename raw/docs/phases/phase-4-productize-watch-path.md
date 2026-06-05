# Phase 4 — Productize the watch path

> Status: **NOT STARTED (PROVISIONAL until a tutor pays)** · Roadmap entry: [`../roadmap.md`](../roadmap.md) (Phase 4)
> Skill to run when this phase opens: `/plan-eng-review`
> Reference: this is the real M1 slice — CONTEXT.md §13.

## Goal
Cart + SlipOK auto-approval + enrollment automation so you stop running pilot #1 by hand.

## Gate
The pilot proved the pain is real AND manual onboarding is hurting.

## Exit criteria
A student can self-serve buy → upload slip → auto-approve → watch, with no human in the loop
for the happy path.

## Open question
_To be sharpened when this phase opens. Likely: SlipOK strict-match tuning (stale-slip window,
receiver matching), and the review-queue stub boundary (CONTEXT.md §9)._

## Implementation detail
_To be produced by `/plan-eng-review`. Anchor on CONTEXT.md §13 internal order: ecommerce
(cart + checkout + slip upload) → payments (SlipOK adapter + strict matcher + dedupe +
enrollment granting + review-queue stub)._

## Guardrail
_None yet — fill in if the session surfaces one._
