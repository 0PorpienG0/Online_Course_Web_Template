---
Title: Video Protection & Watermark
Updated: 2026-06-14
Sources: CONTEXT.md §§8,10,11 (living spec); /office-hours design session, 2026-06-04; PRD-01 video-protect notes
Raw: [CONTEXT.md](../../raw/CONTEXT.md); [design-big-ideas](../../raw/docs/design-big-ideas-2026-06-04.md); [PRD-01](../../raw/docs/PRD-01-core-watch-path.md)
---

# Video Protection & Watermark

> **⚠️ AMENDED — 2026-07-01 pivot.** See [Pivot — Secure Learning System & Native Delivery](pivot-secure-learning-system.md). Native shells change the "never prevention" premise *for capture specifically*: Android `FLAG_SECURE` and Windows/macOS Electron `setContentProtection` **block** screen capture; iOS **detects-and-blanks**; web allows **no student playback**. So the watermark drops to a **supporting** role (analog-hole / camera tracing) and **canvas-burn is dropped from the roadmap**. The single-active-session lock is replaced by a **concurrency cap of 1** via the existing heartbeat. The deterrence-not-prevention philosophy below still holds for the *analog hole*.

**Philosophy: deterrence + traceability, never prevention.** A hard truth is accepted up front:
perfect protection is impossible. Screen recording (OBS / phone camera) defeats everything; the
video bytes must reach the browser; "disable inspect / right-click / F12" is trivially bypassed
cosmetic theater. So the product does not try to *prevent* capture — it makes any leak
**traceable to the buyer**, which is what actually deters sharing. **The watermark is the
product**; see [Business Strategy & the Wedge](business-strategy-and-wedge.md).

## The watermark (the center of gravity)

A **moving CSS-overlay watermark** showing **student name + email + masked citizen-ID** (e.g.
`1-2345-xxxxx-67-8`). It:

- **drifts / repositions every few seconds** to defeat fixed-corner cropping — Lane D builds this as
  a **JS seeded-PRNG path** (next position every ~4–6s via `transform`), *not* a CSS keyframe loop
  (which is identical for every viewer, so it carries no fingerprint);
- is **session-seeded** (a per-session path) for a weak fingerprint — the seed is **`session.id`**,
  which also makes the PRNG pure and unit-testable;
- is a DOM layer *over* `<video>`, independent of the player foundation — so a later burned-in
  version is a pure addition with no rework.

It doesn't prevent capture; it makes a leak traceable to the buyer — the real deterrent
Bioiui / SmartMathPro lean on. **Fail-closed:** the Phase 1 eng-review made watermark rendering a
hard gate — if the overlay fails to render, playback must **not** start, because video playing
*unmarked* silently destroys the product's entire value (see
[Phase 1 Build Plan](phase-1-build-plan.md)). The Lane D grill (2026-06-14) locked the **mechanism**:
a single derived `canPlay = watermarkReady && status === "ok"` gates `play()`, with three layers that
each keep it false — missing identity (guard before mount), a render throw (error boundary →
not-ready), and never-signaled-ready (readiness defaults to `false`, so failure fails closed by
default rather than by catching). **Citizen-ID** is collected at **checkout** (not signup), **stored
full + encrypted at rest**, **displayed masked** — full traceability without a leaked recording
broadcasting the victim's national ID. **PDPA obligations accepted** (consent at capture,
encryption, restricted access). *At the Phase 1 demo stage, use name + email + a masked **sample**
ID only — do not collect real national IDs pre-sale* ([Roadmap & Phases](roadmap-and-phases.md)).

## Token URLs — session-bound, short-TTL, heartbeat re-minted

**Bunny token URLs are SESSION-bound (not IP-bound), short TTL (~5 min), re-minted via the
[heartbeat](course-content-and-access-model.md) as playback continues.** A stolen URL dies in
minutes; switching networks (wifi↔cellular) never breaks playback. **Exact-IP binding was
rejected** — it boots mobile users on every network change. The Phase 1 eng-review pulled this
**re-mint loop into Phase 1** (not deferred), since a short-TTL token would otherwise freeze a demo
lesson mid-pitch — see [Phase 1 Build Plan](phase-1-build-plan.md).

## Single-device lock

- **Policy is a config value.** Default = **`latestWins` (unlimited switching)**: the newest
  login boots the previous session. This prevents only *simultaneous* use, not sequential
  sharing. Optional `cooldownDays` (e.g. 1 switch / 7 days) for stricter clients later.
- **Anti-sharing strategy:** the **[watch-time cap](course-content-and-access-model.md)** is the
  real lever (a shared account burns its hour budget twice as fast and locks early); the device
  lock just stops concurrent streaming. The two features rescue each other.
- Implemented via **Better Auth's session table** — one active session per user; new login
  revokes the prior session.
- **Booting the old device — no realtime infra.** Revocation hits the DB immediately, but the old
  device only learns on its *next* authenticated request; during playback that request is the
  watch-time heartbeat. Dead session → 401 → "logged out elsewhere". Worst case a booted device
  keeps playing already-buffered video for ~one heartbeat (~30s). Accepted: the lock only needs to
  stop *concurrent* streaming. No SSE/websocket/polling added; near-instant push is a Phase 8 option.

> **Built (Phase 1 Lane B).** The session half is implemented: a new login deletes the prior
> `session` row (revoke = delete — the schema has no `revoked` flag), and the shared guard
> (`validateSession` / `sessionGuard`) 401s a missing/expired row. Verified live (two-device boot).
> The request that actually boots the old device is **Lane C's heartbeat** — still to build. See
> [Phase 1 Build Plan](phase-1-build-plan.md).

**Rejected this round:** hard lock + admin-only reset (too much support burden — every new-phone
user emails support); a realtime channel just to boot the old device faster.

## The cheap wins (free or near-free, in scope)

- **Bunny domain/referrer lock** — video plays only from our domain (no off-site embedding).
- `controlsList="nodownload noremoteplayback"` + `disablePictureInPicture` — removes the browser's
  download/cast buttons (kills the lazy click, not a pro).
- **Pre-play notice:** "This video is watermarked with your name and ID; sharing is a crime."
  (psychology on the honest majority).
- Baseline (free via Bunny): **HLS segmented delivery** — no single MP4 to "Save as".

## Explicitly rejected as theater

Right-click / devtools disable, blur-on-tab, "screenshot detection" — understood to be cosmetic
and rejected. **No hardware DRM in M1:** Widevine/FairPlay means a higher Bunny tier + player
complexity (license servers, EME, browser-compat) and is *still* 100% defeated by screen
recording → it doesn't change the picture.

## Upload flow

**Direct browser → Bunny, resumable (tus):** (1) the server calls Bunny to create the video
object + a short-lived signed upload credential; (2) the browser uploads the file **directly** to
Bunny (resumable, survives flaky connections); (3) the returned Bunny `videoId` is stored on the
lesson node. The server never touches the bytes → no bandwidth cost, no serverless body-size
limits.

## Deferred to Phase 8 (M5 hardening session)

- **Burned-in watermark transcode** (per-viewer; Bunny doesn't do it cheaply) — safe to defer
  since the overlay is independent of the player.
- **Forensic / invisible (steganographic) watermarking** — survives screen-recording; the gold
  standard for traceability, but enterprise-grade / expensive.
- **Anomaly detection** (flag accounts watching 18h/day or from 5 countries) — reuses heartbeat
  data already collected; belongs in admin tooling (Phase 6).
- Hardware DRM, devtools-detection aggressiveness. Hardening must be **evidence-driven** — don't
  add prevention theater the M1 session already rejected.

## See Also

- [Course Content & Access Model](course-content-and-access-model.md) — the heartbeat that re-mints tokens and enforces the cap.
- [Phase 1 Build Plan & Eng-Review Decisions](phase-1-build-plan.md) — what of this protection core Phase 1 actually builds.
- [Business Strategy & the Wedge](business-strategy-and-wedge.md) — why the watermark *is* the product.
- [Roadmap & Phases](roadmap-and-phases.md) — Phase 1 (demo watermark) and Phase 8 (hardening).
- [M1 Watch-Path PRD](m1-watch-path-prd.md) — protection scope inside the first slice.
