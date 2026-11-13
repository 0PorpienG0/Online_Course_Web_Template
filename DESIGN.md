# Design System — Refined Studio

**v2.0** — 2026-11-13. N00 shell + home dashboard adopted: the brand accent is
now N00 blue (`brand`, was `ember`) over cool zinc neutrals, and the home page's
diagonal colour band is the one sanctioned gradient. See Decisions Log.

The secure online-course platform's single source of truth for visual design.
Always read this before making any UI, type, color, spacing, or motion decision.

> Scope note: the product lives in `web/` (Next.js, React 19, Tailwind v4, shadcn +
> Base UI). `AGENTS.md` at the repo root describes the product and points here; this
> file governs design. `REDESIGN-PLAN.md` carries the redesign's plan of record.
>
> **Canonical:** THIS file is the source of truth. The exploratory `design-preview.html`
> sandbox it superseded has been deleted; no rendered artifact outranks this file.
>
> **v1 scope:** light theme only. The video player is intentionally always-dark. See
> "Not in Scope" for what is deliberately deferred.

## Product Context
- **What this is:** A fully-closed, enrolled-only online learning platform. Tutors
  provision students; courses are Chapter → Lesson → Video; students watch DRM-lite
  HLS video with a forensic watermark, watch-time budget caps, and native
  Capacitor/Electron shells for OS-level capture-blocking.
- **Who it's for:** Thai tutors and their enrolled students. The interface is
  **Thai-first (ภาษาไทย)**, bilingual Thai + English. Thai is ~90% of on-screen copy.
- **Space/industry:** Private tutoring / anti-piracy secure e-learning.
- **Project type:** Hybrid — grid app shell (dashboard, admin tables, course
  outline, player) + light editorial front-of-house.
- **The memorable thing:** "A calm private studio for serious learning." Warm,
  content-first, cinematic. Not a cold "secure console."

## Aesthetic Direction
- **Direction:** Refined Studio — warm geometric studio. Confident restraint,
  content is the hero, everything else recedes. Cinematic dark player.
- **Decoration level:** Intentional. Clean white surfaces, hairline rings, soft
  shadows. No gradients, no blobs, no decorative illustration — **with one
  exception:** the home dashboard's diagonal colour band behind the greeting
  (N00, `.home-band` in `globals.css`). It lives on `/` only; do not reuse it.
- **Mood:** Quiet, premium, focused. The watermark and security machinery are
  present but never shout.
- **Reference points:** Design from knowledge, no external research (user choice).

## Typography

A **fully-sans** system (N00, v2.0). **Anuphan** carries Thai AND Latin
everywhere — body, UI, headings, numbers — exactly as the N00 mockup does. No serif.

- **UI / Body / Headings / Data:** **Anuphan** — weights 400/500/600/700. Page
  titles, greetings, card titles, buttons, labels, tables and all numbers.
- **Placeholder course art only:** **Bai Jamjuree** (`--font-display`) — the level
  chip and the course name on the generated cover posters and course tiles.
- **Geist** is still loaded but no longer first in any stack (it was the Latin face
  before N00).
- **Mono:** **Geist Mono** — reserved ONLY for true machine strings: session IDs,
  the video watermark, lease/status debug lines. Never for user-facing numbers.
- **Player chrome:** Roboto stays (matches the approved "Broadcast, remixed" player
  mockup). Scoped to the player only via `--font-roboto`.

### Numerals — hard rule
- **All user-facing numbers** (durations, watch-time, roster counts, progress %,
  dates, stat cards) render in the **body sans (Anuphan)** with
  `font-variant-numeric: tabular-nums`. Never in a monospace font.
- **Why:** the user's explicit requirement is a `0` with **no center dot and no
  slash** (plain oval). Anuphan has plain oval zeros; IBM Plex Mono
  and JetBrains Mono have dotted zeros and are banned for numbers. `tabular-nums`
  keeps columns aligned without the "code" look.
- Reserve mono zeros only where the machine-string context is intentional.

### Labels, kickers & eyebrows
- Small section labels / eyebrows / kickers use the **body sans** (Anuphan) at
  12px, weight 500–600, uppercase, letter-spacing ~0.06–0.1em, colored `muted` or
  `brand-ink` — **not mono**. Mono stays reserved for machine strings only. (The
  preview's mono kickers are superseded by this rule.)

### Font stacks
```
--font-sans:    'Anuphan', 'Noto Sans Thai', system-ui, sans-serif;
--font-heading: 'Anuphan', 'Noto Sans Thai', system-ui, sans-serif;
--font-display: 'Bai Jamjuree', 'Anuphan', system-ui, sans-serif;   /* cover art */
--font-mono:    'Geist Mono', ui-monospace, monospace;
--font-roboto:  'Roboto', 'Segoe UI', Arial, sans-serif;   /* player only */
```

### Loading (next/font, in `web/src/app/layout.tsx`) — wired
- `Bai_Jamjuree` and `Anuphan` load from `next/font/google` with
  `subsets: ["thai", "latin"]`, exposed as `--font-bai-jamjuree` / `--font-anuphan`
  (Geist / Geist_Mono / Roboto load latin only). The variable classes sit on `<html>`.
- `globals.css` wires `--font-sans` and `--font-heading` to `var(--font-anuphan), …`
  and `--font-display` to the Bai Jamjuree chain. This once read
  `--font-sans: var(--font-sans);`, which was self-referential and silently fell back
  to OS sans — if Thai ever renders in the wrong face again, check for that cycle first.

### Type scale

No override. Type sizes are Tailwind's defaults today — a v1.0 override table was
designed here but never implemented in code, and it silently collided with
Tailwind's own `text-xl`/`text-2xl`/`text-3xl` (3 tokens, 25 usages, 23 files, all
the same copy-pasted `text-3xl font-semibold tracking-tight` triple). Deleted rather
than implemented: the real gap is a missing `PageTitle`/`SectionHeading` component
layer, not a missing scale. A later phase will extract those components
demand-driven, sized on a rendered screen. Do not reintroduce a parallel scale that
shadows Tailwind's.

- Body line-height 1.65; headings 1.2; heading letter-spacing -0.005em to -0.01em.
- Weights: headings 600 (display 500 at hero), body 400, emphasis/buttons 500.

## Color

Cool zinc neutrals + ONE brand-blue accent (N00). Hex is canonical below; the app
writes them as oklch in `globals.css`.

### Light
| Token | Hex | Usage |
|-------|-----|-------|
| bg          | `#FFFFFF` | page background |
| surface     | `#FFFFFF` | cards, raised surfaces (lifted by a 1px ring + soft shadow, not by fill) |
| surface-2   | `#F4F4F6` | inset panels, search field, stat chips |
| sidebar     | `#FAFAFA` | desktop sidebar rail |
| ink         | `#18181B` | primary text |
| muted       | `#6B6B73` | secondary text |
| border      | `#ECECEF` | hairline borders |
| **brand**   | `#0A66D8` | primary CTA, active nav, progress, focus |
| brand-hover | `#0855B5` | primary hover |
| brand-soft  | `#E3EDFC` | active-state fill, badges, selected rows |
| brand-ink   | `#0852AE` | brand AS TEXT on light/soft (selected row, "See all") — passes AA |
| on-brand    | `#FFFFFF` | text on brand |
| success     | `#3E9B6C` | success fills (finished-course bar) |
| success-ink | `#15803D` | success AS TEXT on white (finished-course %) — passes AA |
| warning     | `#C68A0F` | warnings |
| error       | `#C8412F` | errors |

Home band only (not tokens — literal stops of `.home-band`): brand → `#8F6CF0` →
`#FF7CC8` → `#FFA98A`, 115°, slanted bottom edge.

### Dark (deferred — post-v1, see "Not in Scope")
> v1 ships light-only. A dark palette for the N00 system has not been designed
> yet; the old warm-stone dark set was retired with ember. The player's
> near-black stage is separate and always-on.

- **Approach:** restrained. Brand blue is rare and meaningful — CTA, active state,
  progress, focus only. Everything else is neutral.
- **Brand as text — measured.** `brand` passes 4.5:1 on `surface` (5.38:1) and
  just clears on `brand-soft` (4.55:1); `brand-ink` is the color for brand-as-text
  on `brand-soft` anyway (6.29:1), so selected rows keep margin.
- Player stage stays near-black (`#0E0D0B`).

### Token vocabulary

Two tiers, and they're not interchangeable:

- **Source tier** — `--brand`, `--brand-hover`, `--brand-soft`, `--brand-ink`,
  `--on-brand` in `globals.css`. The only place those literals are written.
- **Consumption tier** — shadcn names reference the source with `var()`:
  `--primary: var(--brand)`, `--primary-foreground: var(--on-brand)`,
  `--ring: var(--brand)`, `--accent: var(--brand-soft)`,
  `--accent-foreground: var(--brand-ink)`, plus the four `--sidebar-*` equivalents.
- **Components write the shadcn names** (`bg-primary`, `text-muted-foreground`,
  `border-border`) — that's the vocabulary the codebase already speaks fluently.
  Measured usage: `text-muted-foreground` 99, `border-border` 51, `bg-background`
  34, `bg-muted` 30, `bg-primary` 12 — versus `bg-surface` 0 and `text-ink` 0 for
  this document's own names. Recoloring the brand is a one-line edit at the source;
  call sites never change.
- **The trap:** shadcn's `--muted` is a *surface* color; this document's "muted" is
  *secondary text*. Same word, opposite roles. In code, secondary text is
  `text-muted-foreground`, NOT `text-muted` — nobody should ever write `text-muted`.
- `web/src/design-system.test.ts` enforces the source-appears-once invariant and
  bans the numbered Tailwind palette outside the player; a copy-pasted literal
  fails the suite.
- This document's hex names (bg / surface / ink / muted / brand…) are the **design
  vocabulary** for discussing and specifying. The shadcn names are what actually
  gets typed in components. Keep the two straight.

## Spacing
- **Base unit:** 4px.
- **Density:** comfortable → spacious.
- **Scale:** `2xs`(2) `xs`(4) `sm`(8) `md`(16) `lg`(24) `xl`(32) `2xl`(48) `3xl`(64).
- Section vertical rhythm ~44px; page gutter 28px; max content width 1120px.

## Layout
- **Approach:** hybrid — grid-disciplined for app surfaces (dashboard, admin tables,
  course outline, player), lightly editorial for front-of-house.
- **Grid:** 3-col card/course grids collapse to 1-col under 760px.
- **Max content width:** 1120px.
- **Border radius (hierarchical):** `sm` 5px, base **8px**, `lg` 12px, `full` 9999px.
  8px base gives a crisp, precise feel (tightened from the current 0.625rem/10px).

## Motion
- **Approach:** intentional and calm. Nothing bouncy in app chrome.
- **Easing:** enter `ease-out` (house curve `--ease-out-expo`,
  `cubic-bezier(.23,1,.32,1)`), exit `ease-in`, move `ease-in-out`.
- **Duration:** micro 100ms, short 180ms, medium 250–400ms, long 400–700ms.
- Entrances fade + small translate (≤4px). Hover on primary CTA lifts 1px.
- **Home dashboard exception (N00):** cards rise in once (18px, 750ms, staggered
  80ms), bars grow from the left, numbers count up, the Continue cover zooms
  slowly. Rows below the fold play once when they first scroll into view —
  never again on horizontal scroll. The phone tab bar's active icon pops. All of
  it is off under `prefers-reduced-motion`.

## Screen Hierarchy

Every surface names one primary element. Everything else supports it; nothing competes.

| Surface | Primary (loudest) | Secondary | Tertiary |
|---------|-------------------|-----------|----------|
| Student dashboard | Course grid (enrolled courses) | Welcome heading | Stat strip (watch-time, active, budget) |
| Video player | The video stage | Scrubber + play control | Budget chip, watermark, chrome |
| Course outline | Lesson list (chapter → lesson) | Chapter headings | Progress rail |
| Admin roster | The student table | Section heading + count | Enroll / export actions |

- Stats **inform**, they don't lead. On the dashboard the stat strip is quieter
  (smaller values, muted labels) than the course cards.
- One CTA per surface reads as the obvious next action (Resume, Enroll, Continue).

## Interaction States

The app already handles most states in code; this section is the shared design
language they must converge on, plus the gaps to close. Always describe what the
**user sees**, and use tokens — never raw Tailwind palette (`bg-green-500` etc.).

**Shared pattern:**
- **Empty:** warm, not blank. One-line heading + a plain sentence of *what to do
  next* + one primary action (or, if the user is powerless, who to contact). Icon is
  a hairline `muted` glyph on `surface-2` — never decorative illustration. Reference
  build: `features/dashboard/dashboard-empty-state.tsx`.
- **Loading:** calm centered spinner or skeleton on the page surface, no layout jump.
  Route-level `loading.tsx` for any DB-bound server page.
- **Error:** reason-coded copy where the reason is known (see the player's
  `BOOTSTRAP_MESSAGES` and roster `REASON_COPY` patterns); a generic "Something went
  wrong." fallback otherwise; always a way out (retry / back).
- **Partial:** show what exists, mark what's pending inline ("Coming soon / Not
  recorded yet"), never a dead CTA.

**Color by state:** success = `success`; *expected limits* (budget low/reached,
session taken over) = `warning`/neutral, NOT error-red (see Security Tone); genuine
failures = `error`.

**Must-fix gaps (found in code, currently unhandled):**
1. No `error.tsx` / `global-error.tsx` anywhere — an unhandled server error renders
   Next's default page. Add a branded, reason-generic error boundary with "back home".
2. No `loading.tsx` on the dashboard route (`app/(app)/page.tsx`) despite several DB
   calls; add one to match its siblings.
3. Empty course-outline (0 chapters, already enrolled) renders a bare bordered box —
   apply the empty pattern ("No lessons yet — check back soon.").
4. Zero-result student search (admin enroll + revoke) shows nothing, indistinguishable
   from "not searched" — add "No students found."

## Security Tone

This product runs on visible security machinery (watermark, watch-time caps, forced
session takeover, capture-blocking shells). These moments decide whether the app
feels like a *calm private studio* or a *surveillance console*.

- **Principle:** present-but-reassuring. Security UI is informative and calm — never
  punitive, accusatory, or alarming.
- **Expected limits are not errors.** Budget-low, budget-reached, and "taken over on
  another device" are foreseeable, normal events → `warning`/neutral color, plain
  factual copy, and a next step ("Contact your tutor if you need more time"). Reserve
  `error`-red for genuine failure.
- **The watermark recedes.** Monochrome, low-opacity, cornered, static — present for
  traceability, never a spotlight (built: `features/player/watermark-overlay`).
- **Voice:** state the fact + the remedy, no blame. Good (in code): "Playback was
  taken over on another device." + "Back to course." Avoid: "You are not allowed…",
  "Violation…", or red banners for routine caps.

## Accessibility (floor — required)

- **Contrast:** AA minimum — 4.5:1 for text < 24px (or < 18.66px bold), 3:1 for large
  text and UI-component boundaries.
- **Brand contrast — measured against the actual oklch tokens in `globals.css`:**

  | Pairing | Ratio |
  |---|---|
  | `brand` text on `surface` #FFF | 5.38 PASS |
  | `brand` text on `brand-soft` | 4.55 PASS (thin — prefer `brand-ink`) |
  | `brand-ink` on `brand-soft` | 6.29 PASS |
  | `on-brand` on `brand` (primary button label) | 5.38 PASS |
  | `on-brand` on `brand-hover` | 7.05 PASS |
  | `muted` on `surface` / `sidebar` / `surface-2` | 5.28 / 5.06 / 4.81 PASS |
  | `success-ink` on `surface` | 5.02 PASS |

- **Phantom failures — do not "fix" these:** `success` (#3E9B6C) reads as failing at
  3.44:1 against a page-background estimate, but `bg-success` is used exactly once,
  as a meter *fill* (3.29:1 against the page, passes the 3:1 UI floor), and
  `--success-foreground` is consumed by nothing — the text-on-green pairing that
  would fail doesn't exist in the product. Likewise `warning` (#C68A0F) reads as
  failing at 2.98:1 in isolation, but the code always pairs it with `ink` at 4.99:1,
  which passes. Always measure the pairing the code actually renders, not the
  pairing the palette implies.
- **One real remaining failure, deferred:** `--input` = `--border`, 1.23:1 against
  the page — a genuine WCAG 1.4.11 failure on form controls. Not fixable by
  darkening the border alone (even a muddy #A79C8B only reaches 2.59:1); the real
  fix is giving inputs a fill distinct from the page, since today an input is
  `bg-background` sitting on a `bg-background` page. **Deferred to the Forms
  phase** — not fixed here.
- **Touch targets:** ≥ 44×44px for any tappable control (already the roster/list std).
- **Focus:** every interactive element shows a visible focus ring — the 3px
  `ring` (brand) at reduced opacity. Never remove outlines without a replacement.
- **Motion:** honor `prefers-reduced-motion` — collapse entrance fade/translate and
  the 1px CTA lift to instant.
- **Language:** the app is Thai-first and `<html lang="th">` is set, so assistive tech
  uses Thai pronunciation. Keep it that way.

## Iconography

- **Hairline monochrome, decorative by default.** An icon may anchor or label a
  data row (e.g. the course-home header's spec-sheet rows), but it stays a quiet
  hairline glyph: `text-muted-foreground` (monochrome — never a colored or filled
  icon), `aria-hidden` (the adjacent text carries the meaning; the glyph is
  structure, not content). The icon column *is* the row's structure; it never
  competes with the fact beside it.
- **Icons never carry tone.** Following Security Tone, an expected-limit or
  warning state recolors the accompanying **text** (`text-warning`), never the
  glyph — a budget-low row keeps its monochrome `Timer` icon and warns in the
  words. Tone lives in copy and text color, never by lighting up an icon.
- **The disclosure chevron.** A collapsible card's one structural icon (first
  used on the course-home outline's chapter `<summary>`): lucide `ChevronDown`,
  hairline `text-muted-foreground`, `aria-hidden` — the summary text carries
  the meaning. It rotates 180° on open via `group-open:` + `transition-transform`
  (state read straight off `<details>`, no JS). Monochrome always: open/closed
  is structure, never tone.

## Media & Placeholders

- **Course thumbnail (no custom image):** on course pages, a flat `surface-2` tile
  with the course initial in `muted`. On the home dashboard (N00 cards), a
  brand-blue cover with the initial in white, so the card rows read as art rather
  than empty boxes (`features/dashboard/home/course-cover.tsx`).

## Not in Scope (v1)

- **App-wide light/dark toggle.** v1 is light-only. The dark token set is retained as
  a designed-but-deferred reference for post-v1; do not wire a theme toggle now. The
  video player stays always-dark (its near-black stage is intentional, not a theme).
- **Exhaustive per-screen state tables.** The shared states pattern + the 4 must-fix
  gaps are in scope; re-documenting every already-working state per surface is not.
- **Per-screen layout specs** beyond the Screen Hierarchy anchor — those belong in
  screen specs if/when written.

## Decisions Log
| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-07-14 | Design from knowledge, no external research | User choice (D1) |
| 2026-07-14 | Memorable thing = "calm private studio for serious learning" | Warm/focused over cold "secure console" (D2) |
| 2026-07-14 | Refined Studio system: warm stone neutrals + one ember accent | Content-first restraint (D3) |
| 2026-07-14 | Radius base tightened to 8px | Crisper, more precise than 10px |
| 2026-07-14 | Typography: Bai Jamjuree (Thai display) + Anuphan (Thai body) + Geist (Latin) | Thai-first app; same-foundry pairing; fully-sans, no serif |
| 2026-07-14 | Numbers in body sans + tabular-nums, never mono | User requires dotless/slashless zero; Anuphan/Geist have plain oval 0 |
| 2026-07-14 | Mono (Geist Mono) reserved for machine strings only | Avoids techy look on user-facing numbers |
| 2026-07-14 | Screen-hierarchy anchor (course grid / video / lesson list / table primary) | Stops stats competing with content (Pass 1) |
| 2026-07-14 | Interaction-states design language + 4 must-fix gaps | Govern ad-hoc states; empty states are features (Pass 2) |
| 2026-07-14 | Security tone: present-but-reassuring; expected limits use warning, not error | Calm studio, not surveillance console (Pass 3) |
| 2026-07-14 | Course-thumbnail placeholder = flat surface-2 + initial, no gradient | Enforce "no gradients" on the real empty surface (Pass 4) |
| 2026-07-14 | Kickers/eyebrows in body sans, not mono | Mono reserved for machine strings (Pass 4/5) |
| 2026-07-14 | Dark mode deferred post-v1; v1 light-only; player always-dark | Reduce v1 scope; no theme toggle exists today (Pass 5) |
| 2026-07-14 | design-preview.html defaults repointed to canonical fonts + marked superseded | Preview was showing the rejected serif system (Pass 5) |
| 2026-07-14 | Accessibility floor added; `ember-ink` #8A4E1E for ember-as-text | Ember text failed WCAG AA at small sizes (Pass 6) |
| 2026-07-14 | Set `<html lang="th">` | Thai-first product; assistive-tech pronunciation (Pass 6) |
| 2026-07-15 | Ember darkened `#BE6E2C` → `#A85F24` (promoted from `ember-hover`); `ember-hover` → `#94521F` | Primary button label (`on-ember` on `ember`) measured 3.74:1, failed AA (Q1) |
| 2026-07-15 | Documented token vocabulary: `--ember`/`--ember-hover`/`--ember-soft`/`--ember-ink`/`--on-ember` are source; shadcn names (`--primary`, `--accent`, etc.) consume via `var()` | Was undocumented; `--muted` (surface) vs. this doc's "muted" (text) is a live trap (Q2) |
| 2026-07-15 | Type-scale override table deleted, not implemented | Designed but never shipped; collided with Tailwind's default `text-xl`/`2xl`/`3xl`; real gap is a missing component layer (Q3) |
| 2026-07-15 | `web/src/design-system.test.ts` enforces source-appears-once + bans numbered Tailwind palette outside player | Makes the token vocabulary a tested invariant, not just documentation (Q4) |
| 2026-07-15 | `success`/`warning` "failures" identified as phantoms — no code path renders the failing pairing | Palette-level contrast checks don't reflect actual usage; re-measured against rendered pairings |
| 2026-07-15 | `--input`/`--border` 1.23:1 contrast failure deferred to Forms phase | Real fix needs a fill distinct from the page background, not a darker border; out of scope here |
| 2026-11-13 | **N00 adopted (v2.0):** brand accent `ember` → N00 blue `#0A66D8` (tokens renamed `--ember*` → `--brand*`); warm stone → cool zinc neutrals; new `success-ink` | User picked the N00 navbar + dashboard mockup and chose to switch the whole app to its blue rather than re-skin it in ember |
| 2026-11-13 | Shell = desktop sidebar (256px, folds to a 76px rail) + glass top bar (page title, search, account); phones = top bar + bottom tab bar, no drawer | N00 navbar decision |
| 2026-11-13 | Home band gradient allowed on `/` only; home motion exception (see Motion) | N00 dashboard decision |
| 2026-11-13 | Home dashboard shows only real-data stats (watched time, lessons completed, up next); no streak, heatmap, daily goal or notifications | Platform records per-lesson progress only; user chose real data over sample numbers |
| 2026-11-13 | Typography → Anuphan for Thai and Latin in every role; Bai Jamjuree only on generated cover art; Geist demoted | User asked for the app to match the N00 mockup exactly, and the mockup is set entirely in Anuphan |
