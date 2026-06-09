---
Source: /grill-me session, 2026-06-09 — reframing Phase 1 Lane E
Collected: 2026-06-09
Published: 2026-06-09
---

# Phase 1 Lane E — Course-Site Demo Reframe (grill session)

A `/grill-me` session reframed Phase 1 Lane E. The original Lane E shipped a **Coursemark
*marketing* page** (a SaaS-style pitch *about* the watermark product: hero "Sell your course.
Keep it yours.", a traceability feature grid, pricing, FAQ — audience = the tutor being pitched).
This session replaced it, as the Phase 1 pitch surface, with the tutor's **own course website**:
a thin, clickable demo path (landing → catalog → detail → player) that a *student* would browse,
shown *to* the tutor as "this is what you'd get." The watermark stays the star — **shown (live in
the player), not told (in marketing copy)**.

The original marketing page is **built and preserved** on branch `features/marketing` (commit
134982c). It is not deleted — it survives as the alternative surface. New work lives on a fresh
branch **`features/course-site`** off `features/marketing`, in a new `features/course-site/`
folder; the marketing component files are left untouched.

## Decisions locked

1. **Reframe.** Build the product surface (the course site), not the meta-pitch (a SaaS page about
   the watermark). A tutor is more convinced by walking *their own* site into a protected player
   than by reading a pricing page. Also aligns with the long-term template vision (CONTEXT §12,
   "customer-focused landing page + course catalog") — the pages survive to Phase 4 instead of
   being thrown away. **Still a thin demo wrapper, not a real storefront**; the watermarked player
   stays the center of gravity.

2. **Four routes**, one seeded course flowing through all of them:
   - `/` landing → `/courses` catalog → `/courses/[id]` detail → `/watch/[lessonId]` player.
   - No fifth page (no About/profile/enroll page). No search/categories.

3. **Landing = plain course-site landing.** Hero (headline + "Browse courses" CTA) + a few featured
   course cards + footer. **No** watermark/pitch copy, pricing section, or FAQ. The "aha" moves
   entirely into the player — the tutor watches their own name drift across the frame. "Shown, not
   told." Less to build, and more convincing as "this is your site."

4. **Branch + folder.** New branch `features/course-site` off `features/marketing`; new
   `features/course-site/` folder. Marketing files untouched in git (preserved, not deleted —
   user's explicit call: "you dont have to remove the code, just change a branch"). `site-nav` /
   `site-footer` are edited in place (rebrand + relink to `/courses`) — that divergence lives only
   on this branch.

5. **Gating.** Catalog + detail are **public**; the watch page is **gated**. Three-way behavior on
   "Start watching":
   - logged-out → `/login`, then back to `/watch/[lessonId]`;
   - logged-in + **enrolled** → player loads;
   - logged-in + **not enrolled** → plain "you don't have access yet" message (**no** cart / buy
     flow — that is Phase 4).
   The gate logic lives on the watch route (real `sessionGuard` + enrollment check); Lane E only
   renders buttons/links. For the demo, log in as the **pre-seeded enrolled student** to reach the
   player (no public preview lesson — that route stays deferred).

6. **Catalog depth.** Seed **3 courses**, all real `Course` rows. Only **1 is the golden playable
   path** (a lesson with a real `bunnyVideoId`); the other **2 are catalog filler** with normal
   detail pages whose "Start watching" lands on the same "coming soon / no access" message — no
   crash, no dead end. Makes the shelf look stocked without a fragile fully-faked catalog. Cost:
   Lane A seed grows 1→3 courses (data only).

7. **Schema fields (add to `Course`, one migration):**
   - `slug String @unique` — clean `/courses/[slug]` URLs (real-shape, survives to Phase 4).
   - `thumbnailUrl String?` — catalog card image; null → gradient/initial placeholder.
   - `priceTHB Int?` — **display-only** price tag for a finished-looking catalog; **inert** until
     Phase 4 wires payments. Nothing reads it for logic.
   - Nothing added to `ContentNode` (`title` + `isPreview` suffice for the lesson list).
   - *(During the grill the routes were sketched as `/courses/[slug]`; with `slug` added this
     holds. If `slug` were skipped, routing would fall back to `id`.)*

8. **Placeholder watch page on this branch.** Lane C (video-protect), D (watermark), and the player
   integration are **not built yet** — `/watch/[lessonId]` exists nowhere. So this branch builds a
   **gated placeholder**: the static watermark mock (reused from the marketing `HeroPlayerMock`)
   behind the **real** `sessionGuard` + enrollment gate. This makes the whole click-path work
   end-to-end *today*, self-contained on `features/course-site`. When the real Bunny player
   integration lands, it **replaces the stand-in at the identical route** (an expected merge
   collision — the placeholder is meant to be replaced). Tradeoff accepted: this demo proves the
   *site + flow*, not the real watermark tech; the watermark-real demo still comes from Lane C/D.

9. **Scope / hard date.** The course-site **becomes the Phase 1 pitch surface** (option a), with
   eyes open:
   - The **watermark-real demo still gates on Lane C/D** — this branch wraps the critical path, it
     does not shorten it.
   - Scope is genuinely bigger than the original "one landing page" (4 routes + 3-course seed + 3
     schema fields + placeholder watch). Still small — a few days, not an afternoon. Against the
     **2026-07-02** hard date that is fine *only if it does not steal time from the watermark
     lanes* (the actual star). If the date gets tight, **cut the filler courses and the price tag
     first**.

## Blast radius

- **Lane A schema:** one migration (3 new `Course` display fields).
- **Lane A seed:** grows 1→3 courses (each with slug/thumbnail/price); both existing enrollments
  stay on the playable course.
- **New code:** `features/course-site/` components + `/courses`, `/courses/[id]`,
  `/watch/[lessonId]` routes; `site-nav` / `site-footer` rebrand (edited in place on this branch).
- **Known future collision:** the placeholder `/watch` route will conflict with the integration
  lane's real player — expected and intended (stand-in replaced at the same route).
