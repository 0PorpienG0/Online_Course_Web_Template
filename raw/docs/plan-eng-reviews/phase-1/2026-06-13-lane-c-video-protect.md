---
Source: /grill-me session, 2026-06-13 — Phase 1 Lane C (video-protect)
Collected: 2026-06-13
Published: 2026-06-13
---

# Phase 1 Lane C — Video-Protect (grill session)

A `/grill-me` session walked the full decision tree for **Lane C — `features/video-protect`**, the
long pole of Phase 1. The build spec (`PHASE1-BUILD.md`, C1–C5) had locked the *what* (per-beat
re-mint, enforce in heartbeat, Supabase, Vitest+Playwright) but stopped short of *how Bunny
delivery actually works*. This session pinned the architecture down to a build-ready contract.

Starting state: Lane C is greenfield (no Bunny code exists). Its seams are already in place —
`sessionGuard()` (B3, `features/auth/session-guard.server.ts`), `getActiveEnrollment()` (LE-1,
`shared/auth/enrollment-guard.ts`), the `Enrollment` shape (`watchSecondsUsed` / `watchCapSeconds` /
`lastBeatAt` / `lastPositionSeconds`), and the placeholder `/watch/[lessonId]` route the real
player replaces. Bunny account confirmed in hand.

## Decisions locked

1. **Delivery = direct HLS via hls.js, not the Bunny iframe embed.** Play the token-authed
   `.m3u8` in **hls.js** on our own `<video>` (Safari native HLS as the same-element fallback). The
   iframe was rejected: it can't refresh the token mid-stream without a reload (→ visible gap,
   fails E2E flow 5), hides `playing`/`visibilitychange` (needed to gate the heartbeat), and makes
   speed/resume awkward. Direct HLS owns the `<video>` element, which is what every other
   requirement (watermark overlay, heartbeat gating, speed, resume, gap-free re-mint) needs. Costs
   ~½ day more in the C1 spike; it's the only path that works in real shape and Phase 4 inherits it.

2. **Directory-scoped token; `{token, expires, hlsUrl}` return; ref-swap re-mint.** An HLS stream
   is a playlist + many `.ts` segments, each a separate CDN request. Sign a **directory prefix**
   (`token_path = /{videoId}/`) so one `{token, expires}` authorizes playlist *and* all segments —
   signing only the playlist 403s every segment. `mintToken(lessonId)` therefore returns
   `{ token, expires, hlsUrl }`, **not** a single signed file URL. Gap-free re-mint: the client
   holds the current `{token, expires}` in a **ref**, an hls.js loader (`xhrSetup`) appends them to
   every playlist/segment request, and the heartbeat response **overwrites the ref**. The next
   segment fetch silently uses the new token. **Never swap `video.src`** (that reloads and gaps).
   *This corrects PHASE1-BUILD's "short-TTL Bunny URL" return shape.*

3. **Heartbeat = four-outcome contract, ordered 401-before-credit, credit-before-cap.**
   - **under cap** → `credited = min(now − lastBeatAt, MAX_INTERVAL)`; write
     `watchSecondsUsed += credited`, `lastBeatAt = now`; re-mint → `{ ok: true, token, expires }`.
   - **just hit cap** → credit + write as above, then `used >= cap` (inclusive) → **refuse to
     re-mint** → `{ ok: false, reason: 'capped' }`, **no token**. Buffered segments drain (≤30s)
     then playback dies. Client shows "watch time used up."
   - **session revoked/expired** → `sessionGuard` 401 **before crediting** (a booted session must
     not accrue time) → client "logged out elsewhere"; old device keeps buffered video ~1 beat
     (CONTEXT §8, accepted).
   - **network/Bunny error** → client-side only → retry + backoff + "reconnecting…", never a silent
     freeze.

   **Refusing the re-mint *is* the enforcement** — no active player teardown. `cap == null` skips
   the cap check (guard-on-null, D4). The cap boundary mirrors `getActiveEnrollment`'s inclusive
   `>=` so mint (C2) and heartbeat (C3) agree on "capped."

4. **Re-mint is event-driven + interval, not interval-alone.** The heartbeat only fires while
   `playing && visible`, but the token dies in ~5 min regardless — so a pause/hidden-tab longer
   than the TTL would 403-stall on resume. Fire an **immediate heartbeat on `play` and on
   `visibilitychange → visible`**, then (re)start the interval, so a fresh token is in hand before
   hls.js asks for the next segment. Crediting stays fair via the clamp (a long pause costs ≤30s —
   CONTEXT §7 "lose ≤1 interval is fair"); **no pause bookkeeping** (no resetting `lastBeatAt` on
   pause, no subtracting paused time). A resume-beat returning `capped`/`401` routes to those
   states instead of resuming.

5. **Both endpoints take `lessonId` only — never a client `enrollmentId`.** Taking an
   `enrollmentId` from the client is an IDOR hole (POST someone else's row). The client only
   legitimately knows the `lessonId` from `/watch/[lessonId]`. Server resolves everything:
   `lessonId → ContentNode (bunnyVideoId, courseId)`, then
   `getActiveEnrollment(store, session.user.id, courseId)` via the `@@unique([userId, courseId])`
   read — mirroring the watch route (`app/watch/[lessonId]/page.tsx`). `enrollmentId` is internal,
   never on the wire. *This corrects PHASE1-BUILD's `mintToken(enrollmentId)` / `heartbeat(enrollmentId)`
   signatures.*

6. **Tunables: `BEAT=15s`, `MAX_INTERVAL=30s`, `TTL=300s`.** The invariant chain `beat ≤
   MAX_INTERVAL ≪ TTL` is what matters. `BEAT=15s` → device-boot lands within ~one beat (§8),
   cap precision ±15s. `MAX_INTERVAL=30s` (=2×beat) → a normal beat is never clamped (honest
   credit), a single dropped beat clamps at 30s. `TTL=300s` (=20 beats headroom) → ~19 consecutive
   beat failures before a gap; also the §10 "stolen URL dies in minutes" figure. Module constants
   in `features/video-protect`, **not** `site.config` (Phase 7); env-overridable later (Phase 4
   re-mint-cadence TODO).

7. **CI is 100% hermetic; real Bunny only in the manual DP4 smoke.**
   - Pure gate + clock math (heartbeat branches, cap boundary, mint gating, 401-before-credit) →
     Vitest over **injected stores**, offline — the existing `session-guard.test.ts` /
     `enrollment-guard.test.ts` pattern. The ★★★ core.
   - Bunny token signing → extracted as a **pure HMAC function**, unit-tested against a fixed key
     with a known-good vector.
   - Client heartbeat loop (C4 failure modes) → mock `fetch`: error → "reconnecting…" + retry;
     `capped` → stop; `401` → "logged out elsewhere."
   - Gap-free re-mint (E2E flow 5) → drive hls.js against a **local fake** (static `.m3u8` + a tiny
     token-checking route in the app-under-test); force a token rotation mid-play; assert
     `currentTime` advances with no `error` event. Proves *our* swap plumbing without Bunny.
   - Real Bunny end-to-end → covered once, manually, by the **DP4 live smoke** on the deployed URL.

8. **Module boundary: mechanism in `video-protect`, assembly in `player`; only C1 is throwaway.**
   - **C1** — genuinely disposable bare `/dev`-style page; its output is knowledge + the pure
     signer + env wiring, not UI.
   - **C2/C3** — real-shape in `features/video-protect`: `mintToken(lessonId)` + `heartbeat(lessonId)`
     route handlers + pure HMAC signer + shared gate. Phase 4 inherits verbatim.
   - **C4** — real-shape **headless protection controller** in `features/video-protect`
     (player-agnostic): holds the token ref, runs the event+interval beat scheduler, makes the
     fetch calls, exposes status (`ok | reconnecting | capped | loggedout`) + current token; plus an
     **hls.js token-loader factory** (appends `?token&expires`, reads the ref). This is what makes
     the Q7 component tests possible and what Integration consumes.
   - **Integration (`features/player`)** — assembly only: `<video>` + hls.js loader + the C4
     controller + Lane D watermark; speed/resume are player concerns. CONTEXT §4's "heartbeat lives
     in player" = the *wiring* lives there; the *mechanism* lives in video-protect.

9. **Transport: route handlers, not server actions.** `mintToken` + `heartbeat` as
   `app/api/.../route.ts` POST handlers returning JSON — trivial for the C4 controller to `fetch`,
   trivial to mock in component tests, and a clean HTTP `401` surface for the booted-session case.
   Both fronted by the existing **`sessionGuard()`** wrapper — Better Auth's `getSession` already
   returns null for a revoked/deleted session, so single-session boot (D3) falls out for free; no
   separate `validateSession` plumbing in the heartbeat path. Per `web/AGENTS.md` (this Next.js has
   breaking changes), confirm the handler signature against `node_modules/next/dist/docs` before
   writing C2.

## Spec corrections (apply to PHASE1-BUILD.md Lane C)

- **C2/C3 signatures:** `mintToken(lessonId)` / `heartbeat(lessonId)` — resolve enrollment
  server-side from session; no client `enrollmentId` (Decision 5).
- **C2 return shape:** `{ token, expires, hlsUrl }` (directory-scoped), not a single signed URL
  (Decision 2).
- **C4 location/shape:** a headless controller + hls.js loader factory in `features/video-protect`,
  consumed by Integration — not a loop wired into a page (Decision 8).

## Blast radius

- **New code:** `features/video-protect/` — pure HMAC signer, `mintToken`/`heartbeat` route
  handlers + shared gate, headless protection controller, hls.js token-loader factory, module
  constants (`BEAT`/`MAX_INTERVAL`/`TTL`).
- **Env:** Bunny library ID, pull-zone hostname, token-authentication security key (`.env`).
- **Operational (TODOS.md):** Bunny allowed-referrer + `localhost` during the spike; re-set to the
  Vercel domain at DP3.
- **Known future collision:** the integration player replaces the Lane E placeholder at
  `/watch/[lessonId]` — expected (stand-in replaced at the same route).
- **Reuses, unchanged:** `sessionGuard()` (B3), `getActiveEnrollment()` (LE-1), the `Enrollment`
  schema. No migration needed for Lane C.
