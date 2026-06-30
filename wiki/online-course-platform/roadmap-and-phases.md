---
Title: Roadmap & Phases
Updated: 2026-06-05
Sources: Roadmap, 2026-06-04; Phase detail files 1–8; CONTEXT.md §13 build sequence (living spec)
Raw: [roadmap](../../raw/docs/roadmap.md); [phase-1](../../raw/docs/phases/phase-1-looks-finished-demo.md); [phase-2](../../raw/docs/phases/phase-2-the-pitch.md); [phase-3](../../raw/docs/phases/phase-3-first-paying-pilot.md); [phase-4](../../raw/docs/phases/phase-4-productize-watch-path.md); [phase-5](../../raw/docs/phases/phase-5-content-tooling.md); [phase-6](../../raw/docs/phases/phase-6-admin-operations.md); [phase-7](../../raw/docs/phases/phase-7-templatization.md); [phase-8](../../raw/docs/phases/phase-8-video-protection-hardening.md); [CONTEXT.md](../../raw/CONTEXT.md)
---

# Roadmap & Phases

> **⚠️ BEING RE-DERIVED — 2026-07-01 pivot.** See [Pivot — Secure Learning System & Native Delivery](pivot-secure-learning-system.md). The commerce-centric phase line below (Phase 4 = cart/SlipOK M1, Phase 7 = fork/variant machine) no longer reflects the direction: commerce phases are cut, native-shell delivery + admin-driven enrollment move up, and Phase 8 video-protection hardening is partly *realized early* by native capture-blocking. Treat the gating *principle* (deepen one client before widening; provisional until a tutor pays) as still valid; the specific phase contents are stale pending a re-plan.

The roadmap runs the full arc — from a pitchable demo all the way to a forkable multi-client
template — but it is **gated and single-line.** Each phase carries a **Gate** (what must be true
before it may start) and assumes the Phase 2 pitch returns a yes. Every phase is an *outcome*,
not a task list; implementation detail is produced by a session (`/grill-me`, `/office-hours`, or
`/plan-eng-review`) when the phase opens.

> ⚠️ **Provisional line:** everything from **Phase 3 down is provisional until a tutor has
> actually paid** (Phase 2 exit). If the pitch returns a *no* or *redirect*, the backlog below
> Phase 2 gets re-derived. **Ordering principle:** deepen one client (Phase 4) before widening to
> the multi-fork machine (Phase 7). See [Business Strategy & the Wedge](business-strategy-and-wedge.md).

## Relationship to CONTEXT.md milestones

CONTEXT.md §13 originally framed **Milestone 1 as the full watch-path slice** (incl. cart + SlipOK
auto-approval) to "build first." The 2026-06-04 wedge session **decomposed that** into a
demo-first sequence: Phase 1 is a looks-finished *subset* (no cart/SlipOK), Phase 3 is a manual
concierge pilot, and **Phase 4 is the real M1 slice** (the original CONTEXT.md §13 / the
[M1 Watch-Path PRD](m1-watch-path-prd.md)). M2→M5 map to Phases 5→8. This is a refinement, not a
contradiction — the demo-first reordering exists to reach a buyer before more code.

## The phases

| Phase | Outcome | Gate | Skill |
|---|---|---|---|
| **1 — Looks-finished demo** | ID-watermarked player + one clean landing page + login, deployed & pitchable | **Now** (no precondition) | `/plan-eng-review` |
| **2 — The pitch** | Demo in front of ONE most-burned tutor, real price quoted; get yes / no / redirect | P1 demo exists AND Track-A wound confirmed | `/office-hours` |
| **3 — First paying pilot (concierge)** | One tutor paid; their students onboarded **by hand**, watching watermarked video | A yes-with-money from P2 | `/grill-me` → `/plan-eng-review` |
| **4 — Productize the watch path (M1)** | Cart + SlipOK auto-approval + enrollment automation; no human in the happy path | Pilot proved the pain AND manual onboarding hurts | `/plan-eng-review` |
| **5 — Teacher/admin content tooling (M2)** | Teacher dashboard, drag-drop tree builder, Bunny upload, PDFs, preview flags, access-policy editor | Content volume too heavy to hand-manage | `/plan-eng-review` |
| **6 — Admin operations (M3)** | Slip review-queue UI, user mgmt, teacher mgmt, order/enrollment views, anomaly detection | Order/support volume is hurting | `/plan-eng-review` |
| **7 — Template-ization (M4)** | Theming tokens, full feature-flag gating, fork/upstream workflow, variant library | A **second** client wants in | `/office-hours` → `/plan-eng-review` |
| **8 — Video-protection hardening (M5)** | Burned-in / forensic watermark, devtools/IP hardening, hardware-DRM revisit | Leakage proven a real, recurring threat at scale (evidence, not fear) | `/grill-me` |

## Phase 1 — the only phase ready to build now

Phase 1 is **READY TO BUILD**; all others are NOT STARTED (Phases 3–8 also PROVISIONAL). Its
implementation order **kills technical risk first** with two spikes before any scaffolding:

1. **Bunny spike** (~½ d) — upload one video, mint a short-TTL token URL, play in bare HTML.
2. **Watermark spike** (~½ d) — moving CSS overlay (name + email + masked sample ID) drifting
   over the video. *This is the product* — get it visibly working first.
3. **Scaffold** (~1 d) — Next.js + Tailwind/shadcn + Better Auth + Prisma + one seeded course.
   **Skip `site.config` flag harness and Docker** (Phase 7 concerns).
4. **Login + single session** (~1 d).
5. **Player page** (~1–2 d) — Bunny player + watermark + speed + resume, gated by login.
6. **Landing page** (~1 d) — the "looks finished" piece.
7. **Manual enrollment toggle** (~½ d) — DB flag / tiny admin. **No cart, no SlipOK.**
8. **Deploy + seed** (~½ d) — throwaway-grade host, real or stand-in tutor content.

**Skip features, not foundations.** The demo is a vertical slice of the *real* template, not a
throwaway. Defer whole modules freely, but the modules you DO build, build in their real shape:
[Enrollment](course-content-and-access-model.md) (real snapshot fields, not a boolean),
ContentNode (a real row even if used flatly), and the
[watermark](video-protection-and-watermark.md) (session-seeded + moving). Safe to throw away:
Docker, host-agnostic infra, the flag harness.

**Hard date:** the demo goes in front of a tutor by **target 2026-07-02** — finished or not.

> **Eng-review refinement (2026-06-05).** A `/plan-eng-review` reordered this to **foundation-first**
> (scaffold + DB before the spikes land in real folders) and **expanded** Phase 1 to include the
> heartbeat token re-mint, single-session enforcement, and watch-cap enforcement — the full real
> `video-protect` core, not a ~½-day spike. It also locked the stack (Supabase Postgres, Vitest +
> Playwright, Vercel demo deploy). See [Phase 1 Build Plan & Eng-Review Decisions](phase-1-build-plan.md)
> — including the standing tension between that scope and the hard date.

## Per-phase workflow

For each phase, in order: (1) open its file in `raw/docs/phases/`; (2) run the named **Skill**
to sharpen the goal / explode it into tasks; (3) fill the phase file's *Implementation detail*;
(4) build — never start a phase whose **Gate** hasn't opened.

## See Also

- [Business Strategy & the Wedge](business-strategy-and-wedge.md) — the *why* behind the gating.
- [Phase 1 Build Plan & Eng-Review Decisions](phase-1-build-plan.md) — the build-ready plan for Phase 1.
- [M1 Watch-Path PRD](m1-watch-path-prd.md) — the detailed spec Phase 4 realizes.
- [Video Protection & Watermark](video-protection-and-watermark.md) — the Phase 1 / Phase 8 core.
- [Template Architecture](template-architecture.md) — the Phase 7 fork/variant machine.
