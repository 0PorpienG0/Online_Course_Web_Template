# Roadmap — Online Course Web Template

Status: ACTIVE · Created 2026-06-04
Altitude: **big ideas only.** Each phase is a milestone-sized *outcome*, not a task list.
Implementation detail lives per-phase in [`docs/phases/`](./phases/).

Related:
- [`CONTEXT.md`](../CONTEXT.md) — the *what / how* (full architecture, M1–M5).
- [`docs/design-big-ideas-2026-06-04.md`](./design-big-ideas-2026-06-04.md) — the *why* (wedge strategy, APPROVED).
- This file — the *when / in what order*.

---

## How to read this roadmap

- **Full arc, gated.** It runs all the way to a forkable multi-client template — but every
  phase carries a **Gate**: what must be true before that phase is allowed to start. You do
  not build a phase until its gate opens.
- **Single line, success-assumed.** The trunk assumes the Phase 2 pitch returns a yes. If the
  pitch instead returns a *no* or a *redirect* (the tutor says the real pain is payment grind
  or professionalism, not piracy), **everything below Phase 2 becomes provisional and gets
  re-derived then.** That risk is deliberately not pre-spec'd.
- **Phases are outcomes; sessions live inside them.** Each phase is sharpened by one or more
  sessions (`/grill-me`, `/office-hours`, or `/plan-eng-review`) that produce the
  implementation detail in its phase file.

> ⚠️ **Provisional line:** everything from **Phase 3 down is provisional until a tutor has
> actually paid** (Phase 2 exit). Do not build wrapper before the yes.

**Ordering principle:** *deepen one client before widening to many.* Productize what a single
paying tutor uses (Phase 4) before building the multi-fork template machine (Phase 7). Don't
build for a customer base of one.

---

## Phase 1 — Looks-finished demo
- **Goal:** an ID-watermarked player + one clean landing page + login, deployed and
  pitchable — the smallest thing that reads as *legit* to a burned tutor.
- **Gate:** now. No precondition.
- **Exit:** the demo is live on a URL, plays a real (or convincing stand-in) lesson with a
  moving name+email+masked-ID watermark, behind login. It *looks finished*.
- **Skill:** `/plan-eng-review` → build.
- **Open question:** citizen-ID at demo stage — use name + email + a **masked sample** ID
  only; do not collect real national IDs pre-sale (PDPA, CONTEXT.md §10).
- **Guardrail — do NOT build:** cart · multi-item checkout · SlipOK auto-approval · recursive
  tree builder · PDF attachments · theming tokens · variant library · multi-teacher · admin
  review queue. All deferred until a tutor pays.
- 📄 Detail: [`docs/phases/phase-1-looks-finished-demo.md`](./phases/phase-1-looks-finished-demo.md)

## Phase 2 — The pitch
- **Goal:** the demo in front of ONE named, most-burned candidate tutor, with a real price
  quoted. Get a yes / no / redirect.
- **Gate:** Phase 1 demo exists AND Track-A wound-confirmation message has been answered (the
  tutor confirmed leakage actually cost them).
- **Exit:** a yes-with-money (deposit), or a clean no with a *reason you didn't predict*. The
  only failure is the hard date (target **2026-06-18**) passing with no pitch made.
- **Skill:** `/office-hours` (prep the pitch; read the reaction afterward).
- **Open question:** does the tutor actually believe traceability deters student sharing? This
  is the load-bearing belief the whole deterrence sale rests on — test it directly.
- 📄 Detail: [`docs/phases/phase-2-the-pitch.md`](./phases/phase-2-the-pitch.md)

## Phase 3 — First paying pilot (concierge)
- **Goal:** one tutor paid; their students onboarded **by hand**, watching watermarked video.
- **Gate:** a yes-with-money from Phase 2.
- **Exit:** real students of a real tutor are watching real content through the demo, access
  granted manually, fee collected by bank transfer you confirm yourself.
- **Skill:** `/grill-me` (scope the concierge boundary) → `/plan-eng-review`.
- **Guardrail — do NOT build:** still no cart, no SlipOK. Everything manual. The pilot's job is
  to prove the pain, not to scale.
- 📄 Detail: [`docs/phases/phase-3-first-paying-pilot.md`](./phases/phase-3-first-paying-pilot.md)

## Phase 4 — Productize the watch path
- **Goal:** cart + SlipOK auto-approval + enrollment automation so you stop running pilot #1
  by hand. This is the real M1 slice (CONTEXT.md §13).
- **Gate:** the pilot proved the pain is real AND manual onboarding is hurting.
- **Exit:** a student can self-serve buy → upload slip → auto-approve → watch, with no human
  in the loop for the happy path.
- **Skill:** `/plan-eng-review`.
- 📄 Detail: [`docs/phases/phase-4-productize-watch-path.md`](./phases/phase-4-productize-watch-path.md)

## Phase 5 — Teacher/admin content tooling (M2)
- **Goal:** teacher dashboard, drag-drop recursive tree builder, direct Bunny upload, PDF
  attachments, preview flags, per-course access-policy editor.
- **Gate:** content volume too heavy to hand-manage (you're editing the DB to add lessons).
- **Exit:** a tutor can build and publish their own course structure without you.
- **Skill:** `/plan-eng-review`.
- 📄 Detail: [`docs/phases/phase-5-content-tooling.md`](./phases/phase-5-content-tooling.md)

## Phase 6 — Admin operations (M3)
- **Goal:** slip review-queue UI, user management (ban, reset, extend access), teacher
  management, order/enrollment views, anomaly detection on heartbeat data.
- **Gate:** order/support volume is hurting; edge-case slips and access requests pile up.
- **Exit:** day-to-day operations run from an admin UI, not from psql.
- **Skill:** `/plan-eng-review`.
- 📄 Detail: [`docs/phases/phase-6-admin-operations.md`](./phases/phase-6-admin-operations.md)

## Phase 7 — Template-ization (M4)
- **Goal:** theming tokens, full feature-flag gating, fork/upstream workflow, component-variant
  library — the machine that makes selling to client #2, #3, #N cheap.
- **Gate:** a **second** client wants in. (This is the "widen to many" line — don't cross it
  for a customer base of one.)
- **Exit:** a new client gets a fork configured via `site.config.ts` + theme tokens only, no
  hand-edits, `git pull upstream` clean.
- **Skill:** `/office-hours` (is multi-client the right business now?) → `/plan-eng-review`.
- 📄 Detail: [`docs/phases/phase-7-templatization.md`](./phases/phase-7-templatization.md)

## Phase 8 — Video-protection hardening (M5)
- **Goal:** burned-in / forensic (steganographic) watermark, devtools/IP-binding hardening,
  hardware-DRM revisit — the deferred protection deep-dive.
- **Gate:** leakage proven to be a real, recurring threat at scale (real evidence, not fear).
- **Exit:** protection scope re-decided with data; chosen hardening shipped.
- **Skill:** `/grill-me` (re-open the deterrence-vs-prevention scope with evidence).
- 📄 Detail: [`docs/phases/phase-8-video-protection-hardening.md`](./phases/phase-8-video-protection-hardening.md)

---

## Per-phase workflow

For each phase, in order:
1. Open its file in [`docs/phases/`](./phases/).
2. Run the **Skill** named in the phase (grill-me / office-hours sharpens the *goal*;
   plan-eng-review explodes it into *tasks*).
3. Fill the phase file's **Implementation detail** section with what the session produces.
4. Build. Don't start a phase whose **Gate** hasn't opened.
