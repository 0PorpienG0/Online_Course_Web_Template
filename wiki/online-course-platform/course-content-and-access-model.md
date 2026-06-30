---
Title: Course Content & Access Model
Updated: 2026-06-09
Sources: CONTEXT.md §§6,7 (living spec); PRD-01 schema notes
Raw: [CONTEXT.md](../../raw/CONTEXT.md); [PRD-01](../../raw/docs/PRD-01-core-watch-path.md)
---

# Course Content & Access Model

> **⚠️ AMENDED — 2026-07-01 pivot.** See [Pivot — Secure Learning System & Native Delivery](pivot-secure-learning-system.md). The `Enrollment` data model is **unchanged**, but access is no longer granted "per purchase" — there is no commerce. Enrollments are created in the **admin page** via **codes (primary) + CSV/manual (fallback)**; signup grants nothing by default. The heartbeat is now also the **concurrency-cap-of-1** enforcement point.

How course material is structured, how access is granted, and how watch-time is
metered. The metering **heartbeat** described here is also what re-mints video tokens and boots
stale devices — see [Video Protection & Watermark](video-protection-and-watermark.md).

## Recursive ContentNode tree

Course content is one **self-referencing `ContentNode` table** of teacher-defined depth:
`id`, `courseId`, `parentId` (nullable), `order`, `type`.

- `type = container` → a grouping (Section / Chapter label), arbitrary depth.
- `type = lesson` (leaf) → one Bunny video + attached PDFs + an `isPreview` flag.

Teachers can build any shape: flat `Course → Lesson`, `Course → Chapter → Lesson`,
`Course → Section → Chapter → Lesson`, or deeper. **1–2 preview lessons** are publicly watchable
(no purchase / no login). **Progress % and resume** roll up recursively — a container's % is the
aggregate of its descendant lessons, computed via a Postgres **recursive CTE or materialized
path** (the choice is deliberately deferred to implementation).

**Accepted complexity:** admin/teacher needs a drag-drop tree builder (Phase 5); the player must
render an arbitrary nav tree; progress requires recursive rollups.

## Access policy — per-course, admin-configurable, snapshotted at purchase

The admin/teacher chooses the policy **per course**; the live state lives on the **Enrollment**
(per user+course) so later course edits don't retroactively punish existing buyers.

**Course** carries the policy:
- `accessType: 'lifetime' | 'duration'`
- `durationDays?` (when `duration`)
- `watchTimeCapHours?` (null = unlimited)

**Enrollment** carries live state:
- `expiresAt?` (computed at purchase; null = lifetime)
- `watchSecondsUsed`
- `watchCapSeconds?` (**snapshotted** from the course at purchase)
- `lastBeatAt?` (server timestamp of the previous heartbeat — basis of the server-clock count; the
  single-device lock guarantees one active playhead, so one column suffices)

**Admin** can edit an enrollment (extend `expiresAt`, top-up / reset the watch budget) and change
a course's policy for *future* buyers only.

> **Catalog display fields (Phase 1 Lane E reframe, 2026-06-09):** separate from the access policy
> above, `Course` also carries presentation fields for the public catalog/detail pages — `slug`
> (`@unique`, clean URLs), `thumbnailUrl?` (card image; null → placeholder), and `priceTHB?` (a
> **display-only** price tag, **inert** until Phase 4 wires payments — no logic reads it). Added by
> the course-site demo; see [Phase 1 Build Plan](phase-1-build-plan.md) ("Lane E — reframed").

> **Build-in-real-shape note:** even the Phase 1 demo builds Enrollment with these real fields
> (not a boolean flag) and ContentNode as a real row even if used flatly — they're the spine of
> later milestones. The Phase 1 eng-review also chose to build the cap **enforce**-branch now
> (guarded on `null`, with a 2-min cap seeded on a test enrollment so the lockout is demoable and
> testable), not just accumulate. See [Roadmap & Phases](roadmap-and-phases.md) and
> [Phase 1 Build Plan](phase-1-build-plan.md).
>
> **As built (Lane A, 2026-06-05):** resume is stored on the Enrollment as `lastPositionSeconds`
> (the flat one-lesson Phase 1 choice; per-lesson resume rides with the deferred recursive progress
> rollup). The recursive `ContentNode` self-relation is real even though the demo uses it flat.

## Watch-time cap — server-clock + clamp (the heartbeat)

The watch-time cap is the project's real anti-sharing lever, and the only access policy with real
cost: it requires a **player heartbeat** (~every 15–30s of *real* playback). **The server is the
sole authority; client-reported seconds are never trusted.** The player POSTs a heartbeat only
while `video.playing && visibilityState === 'visible'`. Per beat the server does:

```
now = serverClock(); delta = now - enrollment.lastBeatAt
credited = min(delta, MAX_INTERVAL)        // e.g. 30s clamp
watchSecondsUsed += credited; lastBeatAt = now
if watchSecondsUsed >= watchCapSeconds: refuse the next token re-mint → playback stops
```

The `min(delta, MAX_INTERVAL)` clamp resolves every edge case at once:
- pause/close = lose ≤1 interval (fair);
- **suppressing beats to dodge the cap = no token re-mint = playback dies in ~5 min** (the cheat
  punishes itself);
- under-reporting is impossible (server clock); spamming beats gains nothing (credit is
  wall-clock, not beat-count).

**One endpoint, three jobs:** the same heartbeat advances the cap, **re-mints the ~5-min Bunny
token** (refused when the cap is exhausted), and **detects a revoked session → boots the old
device**. This is the seam that ties access metering to
[video protection](video-protection-and-watermark.md).

## Tunable values (open)

Heartbeat interval (N seconds) and `MAX_INTERVAL` clamp; token TTL (~5 min); these are tuned in
implementation, not pre-decided.

## See Also

- [Video Protection & Watermark](video-protection-and-watermark.md) — token re-mint, single-device lock, watermark.
- [Phase 1 Build Plan & Eng-Review Decisions](phase-1-build-plan.md) — Phase 1 builds the real-shape Enrollment + cap enforce-branch.
- [Payments & Slip Verification](payments-and-slip-verification.md) — how an Enrollment is created on approval.
- [Template Architecture](template-architecture.md) — the `courses/` feature module this lives in.
- [M1 Watch-Path PRD](m1-watch-path-prd.md) — the concrete schema and the progress-rollup test.
