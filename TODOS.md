# TODOS

Deferred work captured during plan/eng reviews. Each item carries enough context to
pick up cold months later.

## Phase 4

- [ ] **Cache the immutable `lessonId → courseId/bunnyVideoId` resolution in the heartbeat path.**
  - **Surfaced by:** `/plan-eng-review phase 1 lane c` (2026-06-13), Performance review (CC-7).
  - **What:** The heartbeat resolves `lessonId → ContentNode(bunnyVideoId, courseId)` every beat
    (every 15s, per viewer) via `authorizeLesson` (CC-2). That mapping is immutable per lesson.
  - **Why:** Free at demo scale; at Phase-4 concurrency it's N viewers × one redundant indexed
    read every 15s. Remove with a small in-process cache, or fold the IDs into the signed token /
    a one-time client round-trip.
  - **Cons of doing it now:** premature — adds cache-invalidation surface for zero Phase-1 benefit.
  - **Depends on:** nothing; pure optimization. Revisit when Phase 4 adds real concurrency.

- [ ] **Re-mint cadence optimization (D6):** per-beat re-mint is the Phase-1 choice; switch to a
  near-expiry re-mint in Phase 4. Make the tunables (`BEAT`/`MAX_INTERVAL`/`TTL`) env-overridable.

- [ ] **Mid-session 500 `misconfigured` → distinct terminal status (not infinite reconnect).**
  - **Surfaced by:** `/plan-eng-review phase 1 lane d + integration` (2026-06-14), Architecture A2 follow-up.
  - **What:** `beatNow` folds any non-401/403 non-ok heartbeat body into `handleNetworkError`
    (`controller.ts:204-224`), so a `500 {reason:"misconfigured"}` arriving *mid-playback* loops
    "reconnecting" with backoff forever instead of surfacing a terminal "unavailable" state.
  - **Why deferred:** Bunny env is set once at deploy, so a mid-session config failure is rare; the
    A1/A2 mint-bootstrap already handles the common no-creds 500 cleanly at load. Building this now
    would expand the blast radius into Lane C's tested controller (101 Vitest paths) for a rare edge.
  - **Where to start:** add an `"unavailable"` `ProtectionStatus`; map a parsed `reason:"misconfigured"`
    body to it (terminal, no retry), mirroring the 403→"ended" terminal branch. Add a controller test.
  - **Depends on:** nothing; isolated to `controller.ts` + its test.

## Lane D — reframed: combined with hermetic Integration (grill 2026-06-14)

Lane D ("watermark, DOM only") was **collapsed into the hermetic half of Integration** — the
parallelism rationale that justified splitting them died once B/C/E landed. Build-ready decisions
(scope, fail-closed gate, seeded drift, branch/swap, `<CoursePlayer>` assembly, resume/speed) live in
[2026-06-14-lane-d-watermark-grill.md](raw/docs/plan-eng-reviews/phase-1/2026-06-14-lane-d-watermark-grill.md).
Not yet built. Branches `features/player` off `features/video-protect`.

- [ ] **The Bunny-creds deferrals below now also gate the player's *real-playback* close** — the
  combined effort proves the overlay + assembly + fail-closed + resume hermetically, but actual
  streaming still needs the live half (C1 spike, flow 5, DP4) from the section below.

- [ ] **Canvas-burn forensic watermark (D-UI-5).** The DOM `WatermarkOverlay` is strippable — devtools
  node-delete, native fullscreen, PiP, download, and **AirPlay/Chromecast** all bypass it (the raw
  stream goes to the TV without the page's overlay). Only burning the mark into the pixels fixes the
  whole class: composite each frame to a `<canvas>`, paint the identity/drift mark, `captureStream()` →
  play that stream in the visible `<video>` (audio via WebAudio `MediaElementSource → MediaStreamDestination`).
  - **Surfaced by:** `/grill-me` + `/plan-eng-review` (2026-06-14), D-UI-5 / D7.
  - **Why deferred:** per-frame compositing has CPU/battery cost + audio-sync work; the DOM overlay
    deters honest users, enough for the demo.
  - **Where to start:** prototype the canvas pipeline behind a flag; **verify the AirPlay/Cast path
    carries burned-in pixels** (that's the only thing that closes casting). Build before paying users —
    forensic traceability is the wedge.
  - **Decisions:** `raw/docs/plan-eng-reviews/phase-1/2026-06-14-lane-d-watermark-grill.md` (D-UI section).

## Lane C operational (from blast radius)

- [ ] **Bunny allowed-referrer:** allow `localhost` during the C1 spike; re-set to the Vercel
  domain at **DP3**. (Also noted in PHASE1-BUILD Lane C blast radius.)

## Design system apply — Refined Studio (from /plan-design-review 2026-07-14)

State-coverage gaps found in code during the design review. The core DESIGN.md
code-apply (fonts, tokens, radius, `lang="th"`, tabular-nums) is tracked separately as
the next build; these are the deferrable state holes locked as "must-fix" in DESIGN.md.

- [ ] **Branded error boundary (`error.tsx` / `global-error.tsx`).**
  - **Surfaced by:** `/plan-design-review` (2026-07-14), Pass 2 states audit.
  - **What:** There is no `error.tsx` or `global-error.tsx` anywhere under `web/src/app`
    (confirmed repo-wide). Any unhandled server-render exception (e.g. a Prisma
    connection failure) on the dashboard, course outline, watch, or admin surfaces
    renders Next.js's default error page.
  - **Why:** Single biggest structural states gap; a raw framework error page breaks the
    "calm private studio" feel exactly when something is already wrong.
  - **Where to start:** add a root `app/global-error.tsx` + at least an `(app)/error.tsx`
    using the Interaction-States "error" pattern in DESIGN.md — reason-generic copy
    (Thai), calm surface, one "กลับหน้าหลัก / back home" action. Tokens, no raw palette.
  - **Depends on:** nothing. Pairs with the DESIGN.md states section.

- [ ] **Three small empty/loading state holes.**
  - **Surfaced by:** `/plan-design-review` (2026-07-14), Pass 2 states audit.
  - **What & where:**
    1. **Dashboard has no `loading.tsx`** (`app/(app)/page.tsx`) though it makes several
       sequential DB calls (`getMyCourses`, `getViewerRole`, `courseStore.listOwnedBy`);
       its siblings `/courses/[slug]` and `/watch/[lessonId]` both have one.
    2. **Empty course-outline renders a bare box** — `course-outline.tsx:196-259` maps
       `outline.chapters` with no empty branch, so a 0-chapter enrolled course shows an
       empty bordered box. Apply the empty pattern ("ยังไม่มีบทเรียน — No lessons yet").
    3. **Zero-result student search shows nothing** — `enroll-form.tsx:126` and
       `revoke-form.tsx:132` gate the list on `length > 0`, so a real zero-result search
       is indistinguishable from "haven't searched." Add "ไม่พบนักเรียน / No students found."
  - **Why:** Empty states are features; these read as broken/blank at first-use moments.
  - **Depends on:** nothing; each is an isolated component/route edit.

## Lane C — live half still owed (human + Bunny creds; hermetic core landed 2026-06-14)

The whole offline Lane C core (C2/C3 routes, C4 controller, pure signer, 101 Vitest tests) is built
and green on `features/video-protect`. What remains needs real Bunny credentials and/or a browser —
none of it is doable in CI:

- [ ] **Add Bunny secrets to `web/.env`** (not committed): `BUNNY_TOKEN_AUTH_KEY`,
  `BUNNY_STREAM_CDN_HOSTNAME` (pull-zone host, e.g. `vz-xxxx.b-cdn.net`), and a real
  `BUNNY_DEMO_VIDEO_ID`. `.env.example` already documents the new `BUNNY_STREAM_CDN_HOSTNAME`.
  Until these are set the routes return `500 { reason:"misconfigured" }` (by design).
- [ ] **C1 live spike (the disposable half):** upload one video to Bunny, hit `/api/video-protect/mint`
  for a real `lessonId`, and confirm `signer.ts`'s `HS256-` token actually authorizes the real
  `{videoId}/playlist.m3u8` + its segments in **hls.js** in a browser. This is the one place the signer
  is validated against real Bunny — the golden vector in `signer.test.ts` only proves self-consistency.
  If Bunny's scheme differs from the documented `HMAC-SHA256(key, "/{videoId}/{expires}")`, fix `signer.ts`.
- [ ] **E2E flow 5 (gap-free re-mint vs local-fake HLS):** deferred to **Player Integration** (P-lane,
  after C+D) — it needs the real `<video>`+hls.js assembly that doesn't exist yet. The ref-swap plumbing
  is already unit-proven (loader ref-freshness TC4 + controller four-outcome tests).
- [ ] **DP4 live smoke:** full watch path on the deployed URL once Bunny + Vercel are wired.
