---
Title: Phase 1 Build Plan & Eng-Review Decisions
Updated: 2026-06-05
Sources: /plan-eng-review phase 1, 2026-06-05; CONTEXT.md (living spec)
Raw: [PHASE1-BUILD](../../raw/docs/plan-eng-reviews/phase-1/PHASE1-BUILD.md); [phase-1-TODOS](../../raw/docs/plan-eng-reviews/phase-1/TODOS.md)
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
  Lane E: features/marketing   (landing page)
Lane C: features/video-protect (Bunny spike → mint → heartbeat → re-mint → cap-enforce)
        └─ waits on B's sessionGuard. The long pole.
Player integration (player + watermark + resume + speed)
        └─ waits on C + D; shares features/player/ with D → sequential after D
Deploy (Vercel) + seed real content ── last
```

The full ordered, build-ready task list (A1–A4, B1–B4, C1–C5, D1–D3, E1, P1–P3, G1, DP1–DP4, TH1)
lives in the [raw build spec](../../raw/docs/plan-eng-reviews/phase-1/PHASE1-BUILD.md).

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
