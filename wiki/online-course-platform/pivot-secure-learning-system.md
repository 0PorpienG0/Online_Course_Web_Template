---
Title: Pivot — Secure Learning System & Native Delivery
Updated: 2026-07-01
Sources: /grill-me direction-change session, 2026-07-01
Raw: (none — grilled in-conversation; this article is the source of truth)
---

# Pivot — Secure Learning System & Native Delivery

> **THIS IS THE CURRENT DIRECTION (2026-07-01).** Where it conflicts with the older
> commerce-platform articles, this wins. Superseded articles carry a banner pointing here.

## The pivot in one line

Stop building an end-to-end commerce course platform. Build a **drop-in *secure learning
system*** for tutoring businesses that **already run their own sales/admin/commerce**. You
fill the gap they all share — a good, secure place to study — instead of competing with
their storefront.

**Origin:** a friend's market insight ("most tutors already have websites + purchasing;
what they lack is a secure learning system"). **Still no committed buyer** — the
acknowledged standing risk. This *sharpens* the old wedge rather than abandoning it:
"the watermark is the product" → **"the secure learning system is the product,"** with
watermarking demoted to a supporting pillar.

## Why native — the crux

Going native (Capacitor + Electron) is justified by **one capability a browser
fundamentally cannot provide: OS-level screen-capture blocking.** The original spec
conceded that on the web, screen recording defeats everything (traceability only, never
prevention). Native removes exactly that limitation. **Security is the primary reason;
app-store distribution is a bonus.**

## The 13 locked decisions

| # | Decision |
|---|---|
| 1 | Product = **drop-in secure learning system**; commerce stays with the client's existing business. |
| 2 | Native because **security (capture-blocking)** is primary + distribution bonus. `FLAG_SECURE` / iOS capture-detection in scope. |
| 3 | Student **video playback is protected-shell-only**; the web browser is **admin + login/account only** (no student playback). |
| 4 | **Desktop secured in v1** via **Electron** (Chromium on every desktop OS — chosen over Tauri to avoid the WKWebView issues fought during the iOS player work). Mobile via **Capacitor**. |
| 5 | All shells are thin **remote-URL wrappers** over the one Next.js app (no static-export / bundling — SSR, server actions, and Better Auth cookies keep working). Shell server URL stays **config, not hardcoded**. |
| 6 | **Capture tiers (sell honestly):** Android `FLAG_SECURE` = blocked; Windows/macOS Electron `setContentProtection` = blocked; **iOS = detect-and-blank only** (OS limit); web = no playback. |
| 7 | Security model = **concurrency cap of 1 active playback**, enforced via the **existing heartbeat** (takeover-on-play, not kick-on-login). **Remove the single-active-session kick logic.** Unlimited installs/logins; admin force-release. Watermark covers credential time-sharing. |
| 8 | **Online-only, no offline download** (a downloaded file is the unprotected rip target; DRM is out of scope). Consistent with the earlier PWA online-only call. |
| 9 | Watermark stays a **moving DOM overlay** (name + masked ID) — sufficient against the only remaining threat (the analog hole / filming the screen). **Canvas-burn dropped from the roadmap** — native blocking retired the digital-frame-stripping attack it addressed. |
| 10 | **Standalone access provisioning** (no commerce, no per-client integration in v1). Grants happen in the **admin page**: enrollment **codes (primary) + CSV/manual (fallback)**. Signup grants nothing by default. The `Enrollment` data model is unchanged — only its *creation trigger* changed (was payment-approval). |
| 11 | **Three roles kept** (student/teacher/admin); the **teacher scoped dashboard is back in v1 scope**. Authorization via **capability checks + a code-owned role→permissions map** (lean on Better Auth access-control). New roles added by a developer in code; **no runtime role-editor** (deferred). |
| 12 | Student surface: logged-out = login / signup / redeem only (no marketing funnel). Logged-in = **catalog (browse-only, logged-in)** + **My Courses** (enrolled) → course → lessons → watch. Locked courses show as locked; `priceTHB` stays display-only. |
| 13 | **Fork-per-client app publishing** (one generic shell + many backends vs per-client store apps) **deferred to client #2**; v1 is a single deployment. Guardrail: build the shell client-agnostic now (URL is config). |

## What gets cut vs kept

**Cut / archive (off `main`, onto a branch):** cart, checkout, payments / slip upload,
SlipOK verification, the M1 commerce watch-path, and the Phase-7 marketing **variant
library**.

**Kept:** auth, player, video-protect (token mint + heartbeat), courses, **catalog +
course-detail** (repurposed as logged-in discovery on plain theme tokens), and admin.

## Operational heads-up (deferred, not decided)

- **Store accounts:** Apple Developer ($99/yr) + Google Play ($25 one-time); Electron
  code-signing / notarization + an auto-update feed.
- **Silver lining:** no commerce ⇒ **no in-app purchase** ⇒ dodges Apple's 30% cut and
  the 3.1.1 IAP-rejection trap entirely.
- **Auth-in-webview:** email + password works fine in webviews; OAuth / magic-link
  redirect handling needs care *if* added later.
- iOS blank-on-capture UX, push notifications, and the heartbeat-takeover wording are
  implementation-level.

## See Also

- [Native Shell Architecture (Capacitor + Electron)](native-shell-architecture.md) — *how* the shells (#3/#4/#5/#6) are built: 8 grilled decisions (S1–S8).
- [Business Strategy & the Wedge](business-strategy-and-wedge.md) — the wedge this sharpens.
- [Template Architecture & Delivery Model](template-architecture.md) — stack + shells + roles + delivery.
- [Video Protection & Watermark](video-protection-and-watermark.md) — capture-blocking tiers + watermark's reduced role.
- [Course Content & Access Model](course-content-and-access-model.md) — admin-driven enrollment (codes/CSV).
- [Payments & Slip Verification](payments-and-slip-verification.md) — **superseded** (commerce dropped).
- [M1 Watch-Path PRD](m1-watch-path-prd.md) — **superseded** (commerce watch-path dropped).
- [Roadmap & Phases](roadmap-and-phases.md) — phase line being re-derived around this pivot.
