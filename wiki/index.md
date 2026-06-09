# Knowledge Base Index

## online-course-platform

A reusable course-platform template sold as forked, custom sites to Thai tutors — built around a leak-traceable, watermarked video player. Covers the business wedge, gated roadmap, architecture, and the M1 watch-path spec.

| Article | Summary | Updated |
|---------|---------|---------|
| [Business Strategy & the Wedge](online-course-platform/business-strategy-and-wedge.md) | The watermark is the product; sell traceability not prevention; looks-finished demo + hard pitch date (2026-07-02); no committed buyer is the real risk. | 2026-06-05 |
| [Roadmap & Phases](online-course-platform/roadmap-and-phases.md) | Eight gated phases from pitchable demo to multi-client template; Phase 1 ready now, everything below Phase 2 provisional until a tutor pays. | 2026-06-05 |
| [Phase 1 Build Plan & Eng-Review Decisions](online-course-platform/phase-1-build-plan.md) | Build-ready Phase 1 plan from the 2026-06-05 eng-review: 8 locked decisions, scope expanded to the full video-protect core (heartbeat + cap + session-boot), fail-closed watermark, lanes, and test plan — vs the hard date. **Lane A (foundation) built**: web/ scaffold, Prisma 7 schema + migration, seed (Next 16 / React 19 / Supabase). **Lane B (auth) built**: Better Auth email+password, single-session, `sessionGuard` (live-verified). **Lane E reframed (2026-06-09)**: marketing page (preserved on `features/marketing`) superseded by a 4-route course-site demo (landing→catalog→detail→gated placeholder watch) on `features/course-site`; +3 display fields on Course. | 2026-06-09 |
| [Template Architecture & Delivery Model](online-course-platform/template-architecture.md) | Fork-per-client + runtime config flags + component-variant library; Next.js/TS/Postgres/Prisma/Better Auth/Tailwind/Bunny modular monolith; roles & revenue model. | 2026-06-06 |
| [Video Protection & Watermark](online-course-platform/video-protection-and-watermark.md) | Deterrence + traceability, never prevention; moving CSS watermark (name+email+masked ID); session-bound token URLs, single-device lock, upload flow; rejected theater. | 2026-06-06 |
| [Course Content & Access Model](online-course-platform/course-content-and-access-model.md) | Recursive ContentNode tree; per-course access policy snapshotted onto Enrollment; server-clock watch-time heartbeat (one endpoint, three jobs); Course catalog display fields (slug/thumbnail/display-only price). | 2026-06-09 |
| [Payments & Slip Verification](online-course-platform/payments-and-slip-verification.md) | Multi-item cart / one slip; SlipOK strict-match auto-approval with flag-for-review fallback; order state machine; matcher is the highest-value test. | 2026-06-05 |
| [M1 Watch-Path PRD](online-course-platform/m1-watch-path-prd.md) | The first end-to-end vertical slice: signup→browse→cart→checkout→slip→auto-approve→watch; 36 user stories, schema, interfaces, and test strategy. | 2026-06-05 |
