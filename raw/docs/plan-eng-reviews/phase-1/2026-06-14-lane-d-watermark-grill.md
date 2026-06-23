---
Source: /grill-me session, 2026-06-14 — Phase 1 Lane D (watermark) scope + integration
Collected: 2026-06-14
Published: 2026-06-14
---

# Phase 1 Lane D — Watermark + Player Integration (grill session)

A `/grill-me` session walked the Lane D decision tree and **reframed its scope**. The original plan
(PHASE1-BUILD) split **Lane D — Watermark** (`features/player`, "DOM only", parallel to B/C) from a
later **Integration** lane (P1–P3, "after C + D, sequential, shares `features/player/`"). That split
existed for **one reason: parallelism** — build the watermark *while* Lane C (the long pole) built
the Bunny heartbeat.

That rationale is now dead. Lane B is built, Lane C's hermetic core landed 2026-06-14, and Lane E /
course-site is built. There is nothing left to parallelize against, so building D as an isolated,
consumer-less component buys nothing and costs rework (you'd guess at the overlay's API against a
non-existent consumer, then re-open the same folder for integration). **Decision: collapse Lane D and
the *hermetic* half of Integration into one effort**, keeping the watermark overlay as a cleanly
separated module *within* that effort — not shipped alone.

The genuinely Bunny-blocked pieces (real playback, gap-free re-mint E2E "flow 5", DP4 live smoke)
stay deferred exactly as `TODOS.md` already records — they need human Bunny credentials and a browser
and cannot close hermetically regardless of how D is sliced.

## Decisions locked

1. **Scope — combine D + hermetic Integration.** One branch builds: the watermark overlay component,
   the real `<CoursePlayer>` assembly over a `<video>`, the fail-closed gate wired to C4's *actual*
   `ProtectionStatus`, speed control, resume, and the mock→real swap at `/watch`. Designing
   fail-closed (D2) against the *real* controller status instead of a guessed contract is the main
   win. **Deferred (already in TODOS):** C1 live spike, E2E flow 5, DP4 live smoke.
   - *Tradeoff accepted:* no independently-reviewable "watermark-only" PR before the player assembly;
     and this **does not shorten the critical path** to the live demo (real playback still gates on
     Bunny creds).

2. **Fail-closed (D2) — a single derived gate.** `canPlay = watermarkReady && status === "ok"` is the
   only thing that allows `play()`. Three independent layers, any one of which keeps `canPlay` false:
   - **missing identity data** → guard *before* mount; render the error state, never mount `<video>`;
   - **render throw** → an error boundary around the overlay forces `watermarkReady = false` + error UI;
   - **never-signaled-ready** → readiness defaults to `false` (fail-closed by default, not by catching).
   The overlay signals readiness via an explicit `onReady`/`onError` (or a lifted `ready` boolean) —
   no internal magic.

3. **Drift mechanism — JS, not CSS keyframes.** Every ~4–6s a pure **seeded PRNG** yields the next
   `(x%, y%)` within safe bounds; the block moves via `transform: translate` (GPU, smooth). A fixed
   CSS keyframe loop is rejected — it is identical for every viewer (predictable to a cropper, carries
   no fingerprint). `prefers-reduced-motion` → keep repositioning (it's a security feature) but drop
   the transition to an instant jump. Scope = **one** drifting identity block; full-frame tiled
   pattern deferred.

4. **Seed — `session.id`.** Already returned by `sessionGuard()` server-side. Gives the "session-seeded
   path" (a leaked recording's drift sequence ties back to the session) *and* makes the PRNG pure and
   unit-testable (seed → assert exact position sequence).

5. **Identity — server-sourced, plain props.** `/watch` (server component) assembles
   `{ name: user.name || user.email, email: user.email, maskedId: maskedSampleId(user.email), seed:
   session.id }` and passes it to the client overlay. The client reads identity *only* from props
   (the "not client input" mandate, literal end-to-end). `maskedSampleId` is **promoted into
   `features/player`** (out of the throwaway `course-site/player-mock.tsx`) and stays **email-derived
   sample** for Phase 1 — no real citizen ID collected pre-sale (real masked citizen-ID is Phase 4
   checkout).

6. **Tests — RTL carries the logic; the existing E2E already covers D3.**
   - **D3's E2E essentially already exists**: LE-8's third test (`e2e/course-site.spec.ts`) logs in
     the seeded enrolled student, hits `/watch/[lessonId]`, and asserts `getByTestId("watermark")`
     visible + contains name + email. The real overlay keeps that **`data-testid="watermark"`
     contract**, so the test stays green across the mock→real swap **with no Bunny** — because the
     overlay renders over the frame *independent of the token* (an enrolled viewer with no creds gets
     `mint → 500 misconfigured → status ≠ "ok"`, video won't play, but the watermark is still
     mounted).
   - **Component tests (Vitest + RTL + jsdom)** carry what the E2E can't cheaply see: drift
     determinism (seeded PRNG sequence + in-bounds — proven here, *not* in a flaky timing E2E), all
     three fail-closed layers, and the `canPlay` composition.
   - **No route-mocking / fake-HLS for D-scope.** The actual-playback path that needs a fake HLS or
     real Bunny belongs to flow 5 (deferred).

7. **Branch + swap.** Branch **`features/player` off `features/video-protect`** (the only base with
   C's `controller.ts` *and* the `/watch` route + mock; `main` lacks C). The plan's anticipated
   "merge collision" at `/watch` evaporates — sequential and descended from the branch that wrote the
   mock, it's an in-place edit, not a three-way merge. Swap:
   - delete `course-site/player-mock.tsx`;
   - move `maskedSampleId` into `features/player`;
   - rewrite `app/watch/[lessonId]/page.tsx`: **gate untouched** (`sessionGuard` + `getActiveEnrollment`),
     replace `<PlayerMock>` with `<CoursePlayer>`, pass server-assembled identity + `lessonId` +
     resume position + Bunny CDN host; keep `data-testid="watermark"`.
   - *Ordering:* main-merge order is `video-protect → player`; the player PR notes it depends on
     video-protect landing first.

8. **Assembly — one client orchestrator reusing C's machinery.** `app/watch/[lessonId]/page.tsx`
   (server) stays gate + prop assembler and renders `features/player/course-player.tsx` (`"use
   client"`). `<CoursePlayer>` owns the `<video>` ref, controller lifecycle, and status state, and
   **composes** `<WatermarkOverlay>` (the separate presentational module — never knows about
   video/hls/controller). **hls.js is dynamic-imported inside a mount `useEffect`, never at module top
   level** (AGENTS.md: no SSR of hls.js). **Reuse** `hls-loader.ts` + `createProtectionController`
   from `video-protect`; don't reimplement. Controller: `start()` on mount, `stop()`/destroy on
   unmount, status callback → React state. Status UI over the same frame: `reconnecting` → toast,
   **don't force-pause** (let buffer drain — avoids the silent-freeze the review warned of);
   `loggedout`/`capped`/`ended` → pause + terminal message; watermark-fail → never allow play.

9. **Resume (P2) + speed.** Persist resume via a **separate `savePosition(lessonId, seconds)` server
   action** — **not** by extending the heartbeat (heartbeat-core has tested clamp/accounting math;
   keep it untouched and resume independently testable). Debounced (~10–15s) + best-effort flush on
   `pagehide`/`visibilitychange` (not the unreliable `beforeunload`). Seek on `loadedmetadata` when
   `lastPositionSeconds > 0` and not near the end (guard against seeking past duration). Speed =
   ephemeral `playbackRate` buttons (0.5 / 1 / 1.25 / 1.5 / 2), client-only, **no persistence**.
   Cap accounting already measures wall-clock elapsed, so 2× correctly burns the cap faster — no
   extra work.

## Before coding
Read `node_modules/next/dist/docs/` for this Next version's client-component + dynamic-import rules
(AGENTS.md mandate — breaking changes from training data).

## Blast radius

- **New code:** `features/player/` — `watermark-overlay.tsx` (+ `maskedSampleId`), `course-player.tsx`
  (client orchestrator), the seeded-PRNG drift helper, and a `savePosition` server action.
- **Reused, not reimplemented:** `video-protect/controller.ts`, `hls-loader.ts`, `signer.ts`,
  heartbeat route (token/cap), `sessionGuard`, `getActiveEnrollment`.
- **Edited in place:** `app/watch/[lessonId]/page.tsx` (mock → real player; gate unchanged).
- **Deleted:** `course-site/player-mock.tsx` (throwaway, its job — prove the flow — is done).
- **Tests:** new RTL component suite (drift / fail-closed / canPlay); LE-8 watermark E2E carries D3
  unchanged (selector contract preserved).
- **Deferred (Bunny creds + browser, per TODOS):** C1 live spike, E2E flow 5 (gap-free re-mint),
  DP4 live smoke — i.e. real playback. This effort proves the *watermark overlay + player assembly +
  fail-closed + resume/speed*, hermetically; it does **not** prove the stream authorizes against real
  Bunny.

---

# Player UI redesign (grill session 2 — 2026-06-14)

Once real Bunny playback worked (two playback bugs fixed earlier the same day — gate deadlock + uncaught
`AbortError`, see handoffs), the player was *functional* but bare: a single static `▶` glyph and a row of
speed buttons (`course-player.tsx:459`). No scrub bar, time, volume, fullscreen, or buffering state — i.e.
not a player, just a control stub. A second `/grill-me` walked the redesign tree.

The opening recommendation was **demo-minimal** ("credible-enough", one session) per the wedge strategy
(player is a supporting actor; spend hours on the watermark pitch, not player robustness). The user
**overrode it to full-featured** after weighing the cost of the production path (see D-UI-1). Decisions
below reflect that override.

## Decisions locked (player UI)

- **D-UI-1 — Custom control bar, NOT a player library.** Rejected Media Chrome / Vidstack. A library
  would fight the two things that make this product the product: the custom **hls.js instance with the
  token loader** (`hls-loader.ts`) and the **`ProtectionController`** heartbeat/cap/gate wiring — you'd
  re-route the fail-closed gate through the library's event API (easy to break) and rewrite the 23
  DOM-asserting tests in `course-player.test.tsx`. Estimate: production/library path ≈ **4–5× the custom
  bar**, and **~70% of that delta is protection re-integration + test rework, not the visible controls**.
  Building custom keeps the protection layer untouched. *Tradeoff accepted:* hand-rolling scrub-drag /
  buffered-ranges / fullscreen / keyboard, which a library gives free.

- **D-UI-2 — Full feature set (scope override).** Play/pause **toggle** (icon flips — the static glyph is
  the #1 "prototype" tell), **drag-to-seek scrub bar with buffered-range shading**, `current / duration`
  time, **volume slider + mute**, fullscreen, **buffering spinner** (AES-128 HLS *will* stall on demo),
  **keyboard shortcuts**, **auto-hiding controls**, speed. *Not* a one-session job; user accepts the
  larger budget.

- **D-UI-3 — Speed control = single `1×` pill + anchored popover.** Replaces the
  `0.5/1/1.25/1.5/2` button row (the row reads "prototype"; real players never expose every speed as a
  permanent button). One click deep, current value always visible — better than a gear submenu for a
  *course* player where speed is a primary control. Gear/settings menu **reserved** for when
  captions/quality arrive.

- **D-UI-4 — Fullscreen without stripping the watermark.** Native fullscreen on the `<video>` (and PiP,
  and download) paints only the video → the DOM overlay vanishes. So **never invoke native fullscreen on
  the video element.** Instead: `container.requestFullscreen()` on desktop/iPad (overlay lives inside the
  container, survives); **CSS `position:fixed; inset:0` pseudo-fullscreen fallback on iPhone** (no element
  Fullscreen API there — never enters the native player, so the overlay stays painted). Feature-detect
  `document.fullscreenEnabled`/`element.requestFullscreen` to branch. `disablePictureInPicture` +
  `controlsList="nodownload"` on the `<video>` always. *Tradeoff:* iPhone pseudo-fullscreen can't hide
  Safari's chrome (cosmetic, invisible in a laptop-driven pitch); watermark preserved on every platform.

- **D-UI-5 — Canvas-burn forensic watermark (DEFERRED, recorded as the real answer).** The current DOM
  overlay is **not forensic** — any user removes it via devtools, and fullscreen/PiP/download strip it.
  This caps the wedge ("watermark is the product"). Real fix: composite each frame to a `<canvas>`, paint
  the identity/drift watermark on the canvas, `canvas.captureStream()` → play that stream in the visible
  `<video>` (audio piped via WebAudio `MediaElementSource → MediaStreamDestination`). Watermark is then
  **in the pixels** — survives fullscreen, PiP, download, *and* devtools on every platform. Cost:
  per-frame compositing (CPU/battery on mobile) + audio sync — genuine engineering, not a quick task.
  **Plan:** ship the DOM overlay for the pitch demo; build canvas-burn before real/paying users.

- **D-UI-6 — Control-state backbone: `usePlayerControls(videoRef, { canPlay })` hook.** Two structural
  rules: (a) **the media element is the source of truth** — React state *mirrors* `play`/`pause`/
  `timeupdate`/`progress`/`volumechange`/`waiting`/`playing` events, never drives them (letting React
  master and the element disagree makes the UI lie during buffering/seek/autoplay-rejection); (b) **one
  gated command per action** — a single `togglePlay()` that checks `canPlay` and no-ops otherwise, called
  by the button, the video-click, **and** the spacebar; same for `seek()` (clamped) and volume. Keeps the
  fail-closed gate in exactly one place; every play affordance is safe **by construction**. Rejected:
  inline `useState` soup — works for a day, then leaks a gate bypass the moment a new affordance is added.

- **D-UI-7 — State reconciliation + auto-hide.** Control visibility is **derived** from
  `{ canPlay, status, isPlaying, pointerActive }` in the hook (same source-of-truth discipline as D-UI-6),
  not tracked ad-hoc. (1) **Gate-pending** (`!canPlay`) → centered `Loader2` spinner, NOT a dead disabled
  button (a disabled button beside a full bar reads "broken"); controls appear only once `canPlay`. (2)
  **Terminal** (`capped`/`ended`/`loggedout`) → hide the control bar entirely, terminal message owns the
  frame. (3) **Reconnecting** → keep the non-blocking banner, do **not** disable controls (design intent:
  don't pause on reconnect). (4) **Auto-hide** only while *playing* (fade ~2.5s after last pointer move);
  never hide while paused, never hide the spinner or terminal message; on touch, tap toggles visibility.

- **D-UI-8 — Stack.** Icons: **`lucide-react`** (already a dependency, not yet used anywhere — this
  player is its first consumer). Design language: the existing **shadcn tokens**
  (`background`/`foreground`/`border`/`muted`/`primary`) — no bespoke palette.

## Blast radius (player UI)

- **New:** `features/player/use-player-controls.ts` (hook: mirrored media state + gated commands), the
  control-bar UI (scrub/time/volume/speed-popover/fullscreen/spinner), a fullscreen helper (API +
  CSS-fallback branch).
- **Edited in place:** `course-player.tsx` — replace the stub bar (`:459`) with the full control bar;
  route every play affordance through the gated `togglePlay`; spinner-on-pending; `disablePictureInPicture`
  + `controlsList="nodownload"` on the `<video>`.
- **Tests:** `course-player.test.tsx` (23) assert the current DOM → need updating; **new** `usePlayerControls`
  unit tests (mirrored state + gate no-op); the `data-testid="watermark"` contract stays preserved.
- **Deferred:** D-UI-5 canvas-burn forensic watermark (build before paying users).

## Suggested next step
Implement starting with the `usePlayerControls` hook (the backbone), then layer the control bar onto
`course-player.tsx`. Expect to update the 23 DOM-asserting player tests as the bar changes.
