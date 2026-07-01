---
Title: Native Shell Architecture (Capacitor + Electron)
Updated: 2026-07-01
Sources: /grill-me shell-architecture session, 2026-07-01
Raw: (none — grilled in-conversation; this article is the source of truth for the shell layer)
---

# Native Shell Architecture (Capacitor + Electron)

The [Pivot](pivot-secure-learning-system.md) established *that* the product ships as
native shells (Capacitor mobile + Electron desktop) wrapping the one Next.js app over a
remote URL, because OS-level screen-capture blocking is the reason to go native. This
article resolves *how* those shells are built. It refines pivot decisions **#3** (playback
is shell-only), **#4** (Electron desktop + Capacitor mobile), **#5** (thin remote-URL
wrappers), and **#6** (capture tiers) into 8 grilled decisions (**S1–S8**).

**Grounding fact:** today `/api/video-protect/mint` and `/heartbeat` gate on
`sessionGuard()` (auth) + `authorizeLesson()` (enrollment) **only** — nothing
distinguishes a request from a genuine shell versus a plain browser. Closing that gap
(S1) is the crux of the shell layer.

## The threat model that drives S1

The adversary is the **enrolled student themselves** — they hold valid credentials and a
valid Better Auth session cookie. Because every shell is a thin remote-URL wrapper sharing
those cookies, a technical student can read the cookie and replay `/mint` from a plain
browser or `curl`, where no capture-blocking exists — defeating the entire reason to go
native. So the server must prove a playback request came from a **genuine shell**, not
merely a genuine session.

## The 8 locked decisions

| # | Decision |
|---|---|
| **S1** | **Attestation gate (crux).** Shell injects a signed shell-token header (HMAC from a build-time secret) on every request; `/mint` + `/heartbeat` reject playback if it is absent/invalid. All behind **one pluggable `attestPlaybackContext(request)` seam** so strong platform attestation (Play Integrity / App Attest / signed-binary) drops in later **without touching call sites**. Soft in v1; the seam is placed now. |
| **S2** | **App-wide protection.** `FLAG_SECURE` / Electron `setContentProtection` set **once at native startup** and left on — no per-playback JS↔native toggle. The native bridge shrinks to two jobs: inject the attestation header + run iOS capture-detection. Accepted tradeoff: in-shell screenshots of admin/catalog are also blacked out. |
| **S3** | **Repo shaping.** Same repo — `shells/mobile/` (Capacitor) + `shells/desktop/` (Electron) as **standalone npm projects** beside `web/`. No monorepo tooling (Turbo/Nx) in v1; the shells barely share code with `web/` (they load a URL). |
| **S4** | **Version handshake** (the remote-URL trap: web deploys continuously, installed shells are frozen). Shell sends platform + native-capability version **on the S1 header**; the web app holds a **server-side per-platform minimum-supported-version** and walls off playback ("please update") below it. That knob is the emergency kill-switch. No auto-update infra in v1. |
| **S5** | **Client UI signal, strictly separate from the gate.** Shell injects `window.__SECURE_SHELL__ = {platform, version}`, read **only** through one `useShellContext()` hook for UI decisions (hide install banners, render player vs. app-wall). It is **never** consulted for minting/protection — security stays 100% on S1's server-verified header. Prevents the classic "gate security on a client boolean" bug. |
| **S6** | **Login in-app.** Email + password Better Auth login renders inside the webview; the session cookie persists in the native cookie store across restarts. No system-browser handoff in v1. Revisit only if OAuth / magic-link is added (forces PKCE + system browser). |
| **S7** | **Platform sequencing.** v1 leads with **Android (Capacitor) + Electron desktop (Win/macOS)** — where capture-blocking is real. **iOS is an explicit fast-follow, not a v1 blocker** (detect-and-blank only = weakest protection + most gatekept/expensive pipeline). Platform-blind seams (S1/S4/S5) mean iOS slots in with no rework. |
| **S8** | **Server URL = build-time baked config** value per deployment; **no** runtime "enter your server" screen (a phishing vector, and pointless for store-distributed per-client builds). Fork-per-client (pivot #13) = rebuild with a different value; the "config, not hardcoded" guardrail is satisfied. |

## Deferred to implementation-time

- Attestation header crypto details (static vs. rotating HMAC, key handling).
- Bridge transport for iOS detection (Capacitor plugin vs. `postMessage`).
- iOS detect-and-blank UX + the browser "watch in the app" app-wall copy.
- Electron code-signing / notarization + auto-update feeds.
- Offline / no-network shell UX (product is online-only per pivot #8).

## Cross-cutting flag — the heartbeat is shared

S1 (attestation on `/heartbeat`) and pivot decision **#7** (concurrency-cap-of-1 enforced
via the **same** heartbeat) both land on `/api/video-protect/heartbeat`. When the auth
rework is grilled next, design the attestation seam and the concurrency logic as **one
coherent change** to that route, not two independent passes.

## See Also

- [Pivot — Secure Learning System & Native Delivery](pivot-secure-learning-system.md) — the parent direction; this article refines its shell decisions (#3/#4/#5/#6).
- [Video Protection & Watermark](video-protection-and-watermark.md) — capture-blocking tiers and the `/mint` + `/heartbeat` token flow the attestation seam wraps.
- [Course Content & Access Model](course-content-and-access-model.md) — the heartbeat that also carries the version handshake and enforces concurrency-cap-of-1.
- [Template Architecture & Delivery Model](template-architecture.md) — stack + delivery model the `shells/` projects sit beside.
