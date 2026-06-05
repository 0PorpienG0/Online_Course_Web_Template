# Phase 1 — Looks-finished demo

> Status: **READY TO BUILD** · Roadmap entry: [`../roadmap.md`](../roadmap.md) (Phase 1)
> Skill to run before building: `/plan-eng-review` on this slice.

## Goal
An ID-watermarked player + one clean landing page + login, deployed and **pitchable** — the
smallest thing that reads as *legit* to a tutor who's already been burned by leakage. The
watermark **is** the product; everything else here is the wrapper it needs to live inside.

## Gate
Now. No precondition. (Track A — the wound-confirmation message to the tutor — runs in
parallel and gates **Phase 2**, not this build.)

## Exit criteria
- Demo is live on a real URL.
- A real or convincing stand-in lesson plays through a **Bunny token URL**.
- A **moving CSS watermark** (name + email + masked sample ID) drifts over the video.
- Player has speed control + resume, gated behind login (single session).
- One landing page that reads as *finished*.
- You would not be embarrassed to put this in front of a paying tutor.

## Implementation detail

Ordered to **kill technical risk first** (the two spikes before any scaffolding). Estimates
are from the office-hours handoff; the `/plan-eng-review` session should pressure-test them.

1. **Scaffold** (~1 day) — Next.js + Tailwind/shadcn + Better Auth + Prisma + one seeded
   course. **Skip the `site.config` flag harness. Skip Docker.** (Both are template-ization
   concerns — Phase 7, not now.)
2. **Login + single session** (~1 day) — Better Auth, one active session per user.
3. **Bunny spike** (~½ day) — upload one video, mint a short-TTL token URL, play it in bare
   HTML. Proves the one technical dependency that must be real for the demo to feel real.
4. **Watermark spike** (~½ day) — moving CSS overlay (name + email + **masked sample** ID)
   drifting over the video every few seconds. *This is the product* — get it visibly working
   before anything else is polished.
5. **Player page** (~1–2 days) — Bunny player + watermark overlay + speed + resume, gated by
   login. The center of gravity; it must feel real.
6. **Landing page** (~1 day) — one clean page. This is the "looks finished" piece the buyer
   needs to take it seriously.
7. **Manual enrollment toggle** (~½ day) — a DB flag or tiny admin to grant access. **No
   cart, no SlipOK.**
8. **Deploy + seed** (~½ day) — deploy anywhere (throwaway-grade is fine), seed real tutor
   content (or a convincing stand-in).

### Dependencies (must be real)
- **Bunny Stream** account + token-URL minting working end-to-end (the one technical risk).
- The **moving CSS watermark overlay** (CONTEXT.md §10) — the single most important component.

## Architectural alignment — skip features, not foundations
The demo is a **vertical slice of the real template** (CONTEXT.md §13), not a throwaway
prototype. Defer whole *modules* freely (cart, tree builder, multi-teacher) — but the modules
you DO build, build in their **real shape**, because doing so costs ~nothing extra and skipping
it means a rewrite later. Build the demo *inside* the real feature folders (`features/auth`,
`features/player`, `features/video-protect`) on the chosen stack (CONTEXT.md §3).

Must-keep-real-shape (do NOT shortcut these):
- **Enrollment** as the real model shape (CONTEXT.md §7: `watchSecondsUsed`, `expiresAt`,
  snapshot fields) — not a loose boolean flag.
- **ContentNode** as a real row (CONTEXT.md §6) even if used flatly — it's the spine of M2.
- **Watermark** session-seeded + moving (CONTEXT.md §10) — it *is* the product; do it right.

Safe to throw away / defer (no rework risk): Docker, host-agnostic infra, the `site.config`
flag harness, and every deferred module in the guardrail below.

> For `/plan-eng-review`: classify each Phase 1 task as *safe-throwaway* vs
> *do-it-in-real-shape-now* against this principle.

## Open question
**Citizen-ID at demo stage.** The watermark's deterrent power comes from the national ID, but
collecting + encrypting real citizen-IDs (PDPA, CONTEXT.md §10) is heavy for a pre-sale demo.
**Decision: demo with name + email + a *masked sample* ID** (e.g. `1-2345-xxxxx-67-8`). Wire
real ID capture only once a tutor commits (Phase 3+). Do not take on PDPA-sensitive data
before there's a paying buyer.

## Guardrail — do NOT build (protects the ~2-week timeline)
Cart · multi-item checkout · SlipOK auto-approval · recursive tree builder · PDF attachments ·
theming tokens · variant library · multi-teacher · admin review queue · `site.config` flag
harness · Docker. **All deferred until a tutor has paid.** Don't let infra polish eat the two
weeks.

## Hard date
The demo goes in front of one tutor by **target 2026-07-02** — finished or not (that's
Phase 2). A date beats perfection.

> Revised 2026-06-05 from the original **2026-06-18** (+14 days) to absorb a 14-day break
> before the build starts. The build itself is unchanged; only the start slips.
