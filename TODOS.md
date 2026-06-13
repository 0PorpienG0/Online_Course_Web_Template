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

## Lane C operational (from blast radius)

- [ ] **Bunny allowed-referrer:** allow `localhost` during the C1 spike; re-set to the Vercel
  domain at **DP3**. (Also noted in PHASE1-BUILD Lane C blast radius.)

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
