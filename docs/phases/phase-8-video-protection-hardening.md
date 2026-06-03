# Phase 8 — Video-protection hardening (M5)

> Status: **NOT STARTED (PROVISIONAL until a tutor pays)** · Roadmap entry: [`../roadmap.md`](../roadmap.md) (Phase 8)
> Skill to run when this phase opens: `/grill-me`
> Reference: CONTEXT.md §10 (the deferred M5 list).

## Goal
Burned-in / forensic (steganographic) watermark, devtools/IP-binding hardening, hardware-DRM
revisit — the deferred protection deep-dive.

## Gate
Leakage proven to be a real, recurring threat at scale (real evidence, not fear).

## Exit criteria
Protection scope re-decided **with data**; chosen hardening shipped.

## Open question
_To be re-opened in `/grill-me`: with real leakage evidence in hand, where does
deterrence/traceability stop being enough and prevention become worth its cost? The M1 thesis
was "traceability, never prevention" — revisit only if the data forces it._

## Implementation detail
_To be produced by `/grill-me`. Candidate items from CONTEXT.md §10 deferred list: burned-in
per-viewer watermark transcode, forensic/steganographic watermark, anomaly detection,
hardware DRM, devtools-detection aggressiveness._

## Guardrail
Don't add prevention theater (devtools blocking, screenshot detection) that the M1 session
already rejected as cosmetic. Hardening must be evidence-driven.
