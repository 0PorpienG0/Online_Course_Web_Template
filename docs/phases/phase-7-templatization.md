# Phase 7 — Template-ization (M4)

> Status: **NOT STARTED (PROVISIONAL until a tutor pays)** · Roadmap entry: [`../roadmap.md`](../roadmap.md) (Phase 7)
> Skill to run when this phase opens: `/office-hours` → `/plan-eng-review`
> Reference: CONTEXT.md §2 (fork/variant model), §13 (Milestone 4).

## Goal
Theming tokens, full feature-flag gating, fork/upstream workflow, component-variant library —
the machine that makes selling to client #2, #3, #N cheap.

## Gate
A **second** client wants in. This is the "widen to many" line — **do not cross it for a
customer base of one.** (Ordering principle: deepen one client before widening.)

## Exit criteria
A new client gets a fork configured via `site.config.ts` + theme tokens only, no hand-edits,
`git pull upstream` clean.

## Open question
_To be settled in `/office-hours` first: is the multi-client services model still the right
business at this point, or has the pilot revealed a better shape? Don't build the fork machine
on momentum alone._

## Implementation detail
_To be produced by `/office-hours` → `/plan-eng-review`._

## Guardrail
Do not build any of this for a single client. The fork/variant machinery only pays off at 2+
clients (CONTEXT.md §2).
