---
Title: Business Strategy & the Wedge
Updated: 2026-06-05
Sources: /office-hours design session, 2026-06-04; Roadmap, 2026-06-04; CONTEXT.md project context (living spec)
Raw: [design-big-ideas](../../raw/docs/design-big-ideas-2026-06-04.md); [roadmap](../../raw/docs/roadmap.md); [CONTEXT.md](../../raw/CONTEXT.md)
---

# Business Strategy & the Wedge

> **⚠️ PARTIALLY SUPERSEDED — 2026-07-01 pivot.** See [Pivot — Secure Learning System & Native Delivery](pivot-secure-learning-system.md). The wedge is sharpened, not abandoned: the product is now a **drop-in secure learning system** for tutors who *already* have commerce, delivered as native shells; "the watermark is the product" → "the secure learning system is the product." The looks-finished-demo / hard-pitch-date framing below is stale; the "no committed buyer" risk still stands.

The project is a reusable course-platform **template** sold as forked, custom sites to paying
Thai tutors / small schools (Bioiui / SmartMathPro lineage). But the architecture is far ahead
of the business: as of the 2026-06-04 office-hours session, **no committed buyer exists.** For a
services business that — not the code — is the only real risk. The strategy below exists to get
a real yes/no from a real tutor fast.

## The wedge reframe (the central idea)

> You are not building a course platform. You're building **leak-resistant, buyer-traceable
> video delivery** for tutors who've already been burned by leakage. **The watermark is the
> product.** Cart, tree builder, theming, variant library, multi-teacher — all of it is the
> *wrapper* the watermark needs to live inside, not the thing being bought.

**Honesty constraint:** you sell **traceability / deterrence, never prevention.** The spec itself
admits perfect protection is impossible (screen recording defeats everything). The pitch is:
*"If your course leaks, you'll know which student did it — and they know that, because their name
and national ID are burned across every frame."* This is the painkiller Bioiui / SmartMathPro
actually lean on. See [Video Protection & Watermark](video-protection-and-watermark.md).

## Demand evidence (the headline finding)

**Weak / unverified.** Strongest evidence is "I know the market exists" — which is market-exists,
not buyer-committed. 2–3 candidate tutors encountered loosely, no warm intro, no deposit, no
verbal yes with a number. Named anti-pattern: **solution-in-search-of-a-customer** — a 350-line
spec ([CONTEXT.md](../../raw/CONTEXT.md)) written before one buyer confirmed they'd pay.

**The real competitor (status quo):** the most-burned candidate tutor sells today via file links
(Google Drive / YouTube unlisted) and gets pirated — students share or re-sell the link. That
leakage wound is what validates the anti-piracy direction over the other plausible pains
(payment grind, looking unprofessional).

## Chosen approach: looks-finished wedge + hard pitch date

Of four approaches considered (A looks-finished wedge; B paid pilot mid-build; C watermark as a
thin add-on layer; D build full M1 then sell), **Approach A was chosen.** Build the *smallest
thing that reads as legit* — ID-watermarked player + one clean landing page + login — take
payment by hand, and **pitch it to one candidate tutor by a fixed date, finished or not.**

It is the only option that respects the founder's own honest answer — *"both conviction and fear
are true"* — building something that looks real (conviction) while a hard date removes the option
to hide in the backlog (fear). Two confirmed premises drive it: the market needs the product to
**look finished** to close (a naked watermark demo loses the sale), and the biggest risk is
**building the wrong polished thing**, not the architecture.

## Ordering principle: deepen one client before widening to many

Productize what a single paying tutor uses before building the multi-fork template machine.
**Don't build for a customer base of one.** Everything past the first paid pilot is provisional
until a tutor has actually paid — the pitch may return a *redirect* (the real pain is payment
grind or professionalism, not piracy), which would re-rank the entire backlog. This principle
gates the whole [Roadmap & Phases](roadmap-and-phases.md).

## Revenue model

**Owner keeps all revenue; teachers are staff.** No payouts, commission, or marketplace
accounting — all payments go to one bank account. A true revenue-split marketplace is an
explicitly out-of-scope future extension. (Detail in [Template Architecture](template-architecture.md).)

## Success criteria & the assignment

- **By the hard date (target 2026-07-02):** the wedge demo is in front of ONE
  named candidate tutor with a real price quoted.
- **Primary metric:** a yes-with-money (deposit), or a clean no *with a reason you didn't
  predict*. Both are wins. The only failure is the date passing with no pitch made.
- **The pre-code assignment:** pick the ONE most-burned tutor (by *evidence of past leakage*, not
  friendliness) and send one message — not "I built a template" but *"You sell [course]. Has
  anyone ever shared or re-sold your videos? What did that cost you?"* Confirm the wound is real
  before more code. This is the "Track A" wound-confirmation that gates the pitch.

## See Also

- [Roadmap & Phases](roadmap-and-phases.md) — how this strategy sequences into gated phases.
- [Video Protection & Watermark](video-protection-and-watermark.md) — the watermark that *is* the product.
- [Template Architecture](template-architecture.md) — the fork-per-client model and revenue framing.
- [M1 Watch-Path PRD](m1-watch-path-prd.md) — the full slice the wedge is a subset of.
