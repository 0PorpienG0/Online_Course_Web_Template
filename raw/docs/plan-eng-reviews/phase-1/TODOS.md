# TODOS

Deferred work captured during reviews. Each item carries enough context to be picked up cold.

## Phase 4 — Productize

### Re-mint cadence optimization
- **What:** Re-mint the Bunny token only when its TTL is near expiry, instead of on every heartbeat.
- **Why:** Phase 1 re-mints ~10x more than needed (every 15–30s beat against a ~5min TTL). Harmless at demo scale, wasteful at real load (one Bunny API call per beat per active viewer).
- **Context:** Surfaced in the Phase 1 /plan-eng-review perf pass (2026-06-05). Phase 1 deliberately ships the simpler per-beat version; this tunes it when load matters.
- **Depends on:** the heartbeat/re-mint loop (built in Phase 1, `features/video-protect`).

## Phase 1 — Operational checklist

### Bunny referrer / domain-lock config
- **What:** Set Bunny's allowed-referrer so video plays only from the demo's domain (CONTEXT §10 protection). Add `localhost` during the spike or the bare-HTML test gets blocked. Re-check after any domain change.
- **Why:** A domain mismatch makes the video silently refuse to play on the throwaway deploy — looks broken, is actually config. Easy to lose an hour to it right before a pitch.
- **Context:** Surfaced in the Phase 1 /plan-eng-review (2026-06-05). Phase 1 deploys "throwaway-grade," so the domain may change across redeploys.
- **Depends on:** Bunny account (the spike).
