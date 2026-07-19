# Design System — Refined Studio

**v1.3** — 2026-07-15. Kit-board promotions: primary-button hover token + cursor,
hover-lift rule deleted, `EmptyState` primitive, a thinner focus ring, a
per-device touch floor, and badge density. See Decisions Log for the full list.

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
- **Decoration level:** Intentional. Warm surfaces, hairline borders, soft shadows.
  No gradients, no blobs, no decorative illustration.
- **Mood:** Quiet, premium, focused. The watermark and security machinery are
  present but never shout.
- **Reference points:** Design from knowledge, no external research (user choice).

## Typography

A **fully-sans** system. Two Thai faces from the same foundry (Cadson Demak) that
pair by design, with Geist carrying all Latin glyphs. No serif.

- **Display / Headings (Thai):** **Bai Jamjuree** — geometric sans, distinctive at
  large sizes. Weights 500/600/700. Carries hero, section headings, card titles,
  chapter names, stat values.
- **Body / UI / Data (Thai):** **Anuphan** — warm humanist sans, highly legible at
  paragraph sizes. Weights 400/500/600. Carries body copy, buttons, labels, table
  cells, and all numbers.
- **Latin (all roles):** **Geist** — placed first in each stack so the browser picks
  it per-glyph for English; the Thai face sits after and catches Thai characters.
  Weights 400/500/600 (600/700 for Latin display).
- **Mono:** **Geist Mono** — reserved ONLY for true machine strings: session IDs,
  the video watermark, lease/status debug lines. Never for user-facing numbers.
- **Player chrome:** Roboto stays (matches the approved "Broadcast, remixed" player
  mockup). Scoped to the player only via `--font-roboto`.

### Numerals — hard rule
- **All user-facing numbers** (durations, watch-time, roster counts, progress %,
  dates, stat cards) render in the **body sans (Anuphan / Geist)** with
  `font-variant-numeric: tabular-nums`. Never in a monospace font.
- **Why:** the user's explicit requirement is a `0` with **no center dot and no
  slash** (plain oval). Anuphan and Geist both have plain oval zeros; IBM Plex Mono
  and JetBrains Mono have dotted zeros and are banned for numbers. `tabular-nums`
  keeps columns aligned without the "code" look.
- Reserve mono zeros only where the machine-string context is intentional.

### Labels, kickers & eyebrows
- Small section labels / eyebrows / kickers use the **body sans** (Anuphan/Geist) at
  12px, weight 500–600, uppercase, letter-spacing ~0.06–0.1em, colored `muted` or
  `ember-ink` — **not mono**. Mono stays reserved for machine strings only. (The
  preview's mono kickers are superseded by this rule.)

### Font stacks
```
--font-display: 'Geist', 'Bai Jamjuree', system-ui, sans-serif;
--font-sans:    'Geist', 'Anuphan', system-ui, sans-serif;
--font-mono:    'Geist Mono', ui-monospace, monospace;
--font-roboto:  'Roboto', 'Segoe UI', Arial, sans-serif;   /* player only */
```

### Loading (next/font, in `web/src/app/layout.tsx`) — wired
- `Bai_Jamjuree` and `Anuphan` load from `next/font/google` with
  `subsets: ["thai", "latin"]`, exposed as `--font-bai-jamjuree` / `--font-anuphan`
  (Geist / Geist_Mono / Roboto load latin only). The variable classes sit on `<html>`.
- `globals.css` wires `--font-sans` to `var(--font-geist-sans), var(--font-anuphan), …`
  and `--font-heading` / `--font-display` to the Bai Jamjuree chain. This once read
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

Warm stone neutrals + ONE ember accent. Hex is canonical below; convert to oklch
when writing `globals.css` tokens (the app uses oklch).

### Light
| Token | Hex | Usage |
|-------|-----|-------|
| bg          | `#FBFAF8` | page background |
| surface     | `#FFFFFF` | cards, raised surfaces |
| surface-2   | `#F6F3EE` | inset panels, table header, rails |
| ink         | `#2A2723` | primary text |
| muted       | `#6E675E` | secondary text |
| border      | `#E7E3DD` | hairline borders |
| **ember**   | `#A85F24` | primary CTA, active nav, progress, focus |
| ember-hover | `#94521F` | primary hover |
| ember-soft  | `#F6EADB` | active-state fill, badges, focus ring |
| ember-ink   | `#8A4E1E` | ember AS TEXT on light/soft (active-row label, badge text) — passes AA |
| on-ember    | `#FFFBF6` | text on ember |
| success     | `#3E9B6C` | success states |
| success-ink | `#2F7551` | success AS TEXT on light/surface (upload-ready status label, check icon) — passes AA |
| warning     | `#C68A0F` | warnings (pushed yellow so it never reads as ember) |
| error       | `#C8412F` | errors |

`ember` was darkened to `#A85F24` (from `#BE6E2C`) to fix the primary button label
failing WCAG AA (see Accessibility). `#A85F24` was already the approved
`ember-hover` — this promotes an existing color rather than adding a new one,
keeping the "one ember" promise. `ember-hover` moves down to `#94521F`.

### Dark (deferred — post-v1, see "Not in Scope")
> v1 ships light-only. This palette is designed and retained for a future dark
> theme; do not wire a theme toggle now. The player's near-black stage below is
> separate and always-on.

| Token | Hex |
|-------|-----|
| bg          | `#1C1A17` |
| surface     | `#242019` |
| surface-2   | `#2B2620` |
| ink         | `#F4F1EC` |
| muted       | `#A39A8D` |
| border      | `rgba(255,255,255,.10)` |
| ember       | `#D98A3D` |
| ember-hover | `#E59A50` |
| ember-soft  | `rgba(217,138,61,.14)` |
| on-ember    | `#1C1A17` |
| success     | `#59B587` |
| warning     | `#E0B54B` |
| error       | `#E8695A` |

- **Approach:** restrained. Ember is rare and meaningful — CTA, active state,
  progress, focus only. Everything else is warm neutral. That restraint is a taste
  rule, not a contrast workaround — see below.
- **Ember as text — measured, current numbers.** The darkened `ember` (`#A85F24`)
  now passes 4.5:1 as small text on `surface`/`bg` (4.85:1 / 4.65:1), so the old
  blanket "ember is never a small-text color" no longer holds. It still **fails on
  `ember-soft`** (4.09:1) — and `ember-soft` is exactly where ember text lands in
  practice (active-row labels, badge text). So `ember-ink` (`#8A4E1E`) stays as the
  color for ember-as-text, especially on `ember-soft`. Full numbers in Accessibility.
- **Dark mode:** raise ember lightness, keep saturation calm. Never pure black;
  the darkest surface is `#1C1A17`.
- Player stage stays near-black (`#0E0D0B`) with a faint ember radial glow.

### Token vocabulary

Two tiers, and they're not interchangeable:

- **Source tier** — `--ember`, `--ember-hover`, `--ember-soft`, `--ember-ink`,
  `--on-ember` in `globals.css`. The only place those literals are written.
- **Consumption tier** — shadcn names reference the source with `var()`:
  `--primary: var(--ember)`, `--primary-hover: var(--ember-hover)`,
  `--primary-foreground: var(--on-ember)`, `--ring: var(--ember)`,
  `--accent: var(--ember-soft)`, `--accent-foreground: var(--ember-ink)`, plus the
  four `--sidebar-*` equivalents.
- `--primary-hover` is this project's addition, not stock shadcn — shadcn ships no
  hover name, which is why the button reached for `bg-primary/80` instead. On a
  light page an 80%-opacity ember composites *lighter*, so the button got paler on
  hover rather than darker. The primary button's hover is now
  `hover:bg-primary-hover`, which resolves to `ember-hover` and genuinely darkens.
  Never write `hover:bg-primary/<n>`.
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
- This document's hex names (bg / surface / ink / muted / ember…) are the **design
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
- **Approach:** intentional and calm. Nothing bouncy.
- **Easing:** enter `ease-out`, exit `ease-in`, move `ease-in-out`.
- **Duration:** micro 100ms, short 180ms, medium 250–400ms, long 400–700ms.
- Entrances fade + small translate (≤4px).
- **Buttons do not lift on hover.** Hover is a *colour* change only (see Color →
  `--primary-hover`); the only transform is a 1px press-down on `:active`. A v1.0
  rule here specified a 1px hover lift; it was never implemented, and on review of
  the rendered button the human chose to keep the button's existing shape and
  change only the hover colour. Do not reintroduce the lift.
- **Buttons show `cursor: pointer` on hover.** They render as real `<button>`
  elements, which default to the arrow cursor; the pointer is a deliberate
  affordance. `disabled:pointer-events-none` suppresses it when disabled.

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
- **Ember contrast — measured against the actual oklch tokens in `globals.css`:**

  | Text color | on `surface`/card #FFF | on page `bg` #FBFAF8 | on `ember-soft` #F6EADB |
  |---|---|---|---|
  | `ember` #A85F24 | 4.85 PASS | 4.65 PASS | 4.09 FAIL |
  | `ember-ink` #8A4E1E | 6.58 PASS | 6.31 PASS | 5.55 PASS |

  The primary button label (`on-ember` on `ember`) is 4.71:1 PASS — the darkening
  fixed it (`on-ember` on `ember-hover` is 5.85:1). `ember` as a fill/bar against
  the page is 4.65:1, comfortably over the 3:1 UI-component floor. But `ember`
  still **fails on `ember-soft`** (4.09:1), which is exactly where ember-colored
  text lands in practice (active-row labels, badge text) — use `ember-ink`
  there and anywhere else ember-colored text is unavoidable; otherwise carry ember
  as fill/bar/dot/icon/ring (a taste preference, not a contrast requirement, now
  that plain `ember` text passes on `surface`/`bg`). Accepted consequence: `ember`
  and `ember-ink` are now only 1.36:1 apart — near-identical siblings, known and
  kept. (Alternative tested and rejected: lightening `ember-soft` until `ember`
  passed on it pushes `ember-soft` to `#FBF6EF`, 1.03:1 against the page — no
  longer a visible tint.)
- **success-ink contrast — measured against the actual oklch tokens in `globals.css`:**

  | Text color | on `surface`/card #FFF | on page `bg` #FBFAF8 |
  |---|---|---|
  | `success` #3E9B6C | 3.44 FAIL | 3.29 FAIL |
  | `success-ink` #2F7551 | 5.55 PASS | 5.32 PASS |

- **success was a phantom failure — it no longer is; use `success-ink`:** `success`
  (#3E9B6C) measures 3.44:1 against white and fails the 4.5:1 AA text floor. This
  was accepted as a phantom because `bg-success` appeared only as a meter *fill*
  (3.29:1 against the page, passes the 3:1 UI floor) and `--success-foreground` was
  consumed by nothing — no text-on-green pairing existed in the product. That's
  changed: the course tree-row kit (direction v4) sets a "video ready" status label
  and its check icon in success color — a real success-as-text pairing. Use
  `success-ink` (`#2F7551`) there: 5.55:1 on `surface`/card, 5.32:1 on page `bg`,
  both comfortably PASS. Same relationship `ember-ink` has to `ember`.
- **Phantom failure, still phantom — do not "fix" this:** `warning` (#C68A0F) reads
  as failing at 2.98:1 in isolation, but the code always pairs it with `ink` at
  4.99:1, which passes. Always measure the pairing the code actually renders, not
  the pairing the palette implies.
- **One real remaining failure, deferred:** `--input` = `--border`, 1.23:1 against
  the page — a genuine WCAG 1.4.11 failure on form controls. Not fixable by
  darkening the border alone (even a muddy #A79C8B only reaches 2.59:1); the real
  fix is giving inputs a fill distinct from the page, since today an input is
  `bg-background` sitting on a `bg-background` page. **Deferred to the Forms
  phase** — not fixed here.
- **Touch targets:** ≥ 44×44px for any tappable control **on coarse pointers**.
  The floor is enforced per input device, not globally: `Button` (default) and
  `Input` are `h-10` (40px) with `pointer-coarse:h-11`, so a mouse keeps the
  tighter 40px visual and a finger gets 44px. This resolves what looked like a
  conflict between "keep the button's size" and the touch floor — they were never
  in conflict, they just apply to different devices. 40px on a fine pointer clears
  WCAG 2.5.8 (24px, AA) comfortably; 44px is Apple HIG's touch guidance and WCAG
  2.5.5 (AAA). The `xs`/`sm` button sizes are deliberately exempt: bumping them
  would collapse the size ladder into one size on mobile.
- **Focus:** every interactive element shows a visible focus ring — a **1px
  full-strength `ember` ring** (`focus-visible:ring-1 focus-visible:ring-ring`)
  plus an `ember` border. Never remove outlines without a replacement.
  - This replaces a 3px `ring-ring/50` ring. Half-opacity ember over a warm page
    composites to a muddy wash rather than a deliberate line — the old ring's
    problem was as much the opacity as the width.
  - v1.0–v1.1 of this document described "the 3px `ember-soft` ring already
    defined". That ring never existed in code; the prose was wrong, not the CSS.
  - **Known gap:** on a *bordered* control the ember border + ring give 2px of
    contiguous ember, but on the primary button (ember border on an ember fill)
    and the borderless sidebar nav, focus reads as a single 1px line. That clears
    WCAG 1.4.11's 3:1 contrast floor (ember on `bg` = 4.65:1) but is under the 2px
    perimeter of WCAG 2.2 SC 2.4.11 (AA). Accepted for now on the human's explicit
    pick of the thinnest option; `ring-2` is the one-word upgrade if it proves too
    quiet in real use.
- **Motion:** honor `prefers-reduced-motion` — collapse entrance fade/translate to
  instant. (There is no CTA hover lift to collapse; see Motion.)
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

- **Course thumbnail (no custom image):** flat `surface-2` tile with the course
  initial (or a hairline lesson icon) in `muted`. No gradient, no decorative fill.
  This replaces the preview's ember-gradient placeholder — gradients are banned
  system-wide, and this is the real, recurring empty surface.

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
| 2026-07-15 | Primary button hover = `--primary-hover` (→ `ember-hover`), replacing `bg-primary/80`; new consumption token | `/80` composites lighter on a light page — the button got *paler* on hover. Promoted off the kit board |
| 2026-07-15 | Buttons get `cursor-pointer`; the 1px hover-lift rule is deleted, button shape (h-10, rounded-lg) kept as-is | Human review of the rendered kit board: keep the existing shape, change only hover colour + cursor. The lift was specified in v1.0 but never built |
| 2026-07-15 | `EmptyState` promoted to `shared/ui/empty-state.tsx` as the centered-card candidate (ก); candidates ข + ค deleted | Kit-board Q6 choose-and-promote gate; losers deleted in the same commit. `DashboardEmptyState` adopts it in the Phase 4 pilot, not here |
| 2026-07-15 | Focus ring: 3px `ring-ring/50` → 1px full-strength `ring-ring`, all 9 sites | Human picked the thinnest board option (ง). Half-opacity ember washed out; full-strength reads as a deliberate line. Known 2.4.11 gap on borderless controls, accepted |
| 2026-07-15 | Touch floor enforced per input device: 40px on fine pointers, `pointer-coarse:h-11` → 44px on touch (Button default + icon, Input) | Dissolves the "keep the size" vs. 44px-floor conflict — they apply to different devices. `xs`/`sm` exempt to preserve the size ladder on mobile |
| 2026-07-15 | Badge density px-2 py-0.5 → px-2.5 py-1; pill shape and tinted+bordered fill kept | Human picks 1ก/2ข/3ก. Thai stacks vowels and tone marks above/below the baseline; the tight box crowded them |
| 2026-07-15 | Input fill unchanged — Forms-phase deferral of the 1.23:1 failure still stands | Human picked 1ก (no change), so the kit board did NOT pull the Phase 6 decision forward |
| 2026-07-15 | `CourseCard` locked to "Cover Studio" (cover-led): full aspect-video thumbnail leads, hover-reveal play glyph is the only thing on the photo, meta/progress/next-up in a quiet strip below. Losing variants deleted | Dashboard component board, human pick. The card is the yardstick (shared by `/` and `/courses`), so the cover-led read sets the grid's rhythm. A merge variant fusing it with the progress-ring direction was built and rejected in favour of the simpler original |
| 2026-07-15 | The course card renders NO description | Human pick. A two-line blurb under every title turned the grid into a wall of prose and buried the two things a returning learner wants: where am I, and what's next. `DashboardCourseView.description` stays populated for other course-site surfaces |
| 2026-07-15 | Dashboard "continue" banner locked to "Marquee Next": next-lesson title at hero scale (4xl/5xl) leads, contained thumbnail tile beside it, segmented per-lesson progress rail. Losing variants deleted | Dashboard component board, human pick. Confidence comes from type scale + density, not a photo scrim. Progress visualizes the lesson count directly instead of collapsing to a percentage; >20 lessons falls back to one continuous meter, since per-lesson segments degenerate into sub-pixel slivers |
| 2026-07-15 | `DashboardHero`'s full-bleed thumbnail + `bg-gradient-to-t from-black/70` scrim deleted; gradients now guarded by `src/design-system.test.ts` (Rule 5) | The scrim was the last live gradient and existed only to keep white copy legible over raw photography — both banned. The ban was documented since 2026-07-14 but nothing structurally stopped a re-paste; `black`/`white` have no numbered shades, so the numbered-palette rule never caught it |
| 2026-07-15 | Stat display locked to "Overall": one composite completion figure (Σcompleted / Σlessons) + hairline meter, raw counts demoted to a muted supporting row. Losing variants deleted | Dashboard component board, human pick. Three separate counters asked the learner to do arithmetic ("3 in progress, 2 done… out of how many?"). Also settles the standing hierarchy violation: values rendered at `text-2xl`, exactly as loud as a card title, against "stats inform, they don't lead" — the headline is now `text-xl`, smaller than a card title |
| 2026-07-15 | Stat display copy translated to Thai on promotion | The board's variants were drafted in English on a staff-only route; the real dashboard is Thai-first (~90%) and its card/hero siblings were already Thai |
| 2026-07-16 | `AccountSummary` locked to "identity leads": initial avatar + name at `text-2xl`, with role / member-since / lease status receding to a quiet meta row under a hairline rule. Losing variants (the record leads; the lease leads) deleted with the board | Account component board, human pick. `/account` is absent from the Screen Hierarchy table, so no primary was ever defined for it — the board put that question to a person as three defensible answers. Identity leading answers "whose account is this" in one glance; the alternative that led with the lease made a page about *you* into a status console, against Security Tone |
| 2026-07-16 | The lease renders as one small `Badge` in the meta row — `success` when active, `warning` when idle, `neutral` when absent. Never ember, never red, never a headline | Follows from the pick. Idle is an expected, normal fact (Security Tone: expected states use warning, not error). Ember is rare-and-meaningful (CTA / active / progress / focus) and a status chip is none of those. The composite is guarded by a test asserting the lease never occupies a heading |
| 2026-07-16 | `/account` dates pinned to the `en-GB` locale rather than an implicit `toLocaleDateString()` | Human pick. An implicit locale resolves to the *host's* default at render time (usually en-US), so the format would silently change with the deploy target. `th-TH` was rejected for now: it renders the Buddhist era (2568), a product decision nobody has taken. The rendered timezone is still the host's — the remaining half of this gap, deferred |
| 2026-07-16 | `/account` + the change-password page's chrome translated to Thai; the change-password FORM left untouched | Promotion convention (same as the stat display). Q5 scoped this page to chrome only — title, copy, back-link — so the two screens don't read as different products across one click. `ChangePasswordForm`'s internals, including its still-English submit button, belong to the Forms phase |
| 2026-07-16 | Iconography: hairline monochrome (`text-muted-foreground`), `aria-hidden`, decorative; icons never carry tone (warning recolors text, not the glyph) | Course-home header locked the icon-row language; rule 5a promoted from board to system doc |
| 2026-07-17 | Course-home outline interaction pass (grill picks 1a 2c 3a 4a): every hasVideo row is a full-row `next/link` to `/watch/{lessonId}` (completed rows too — rewatch is legal; coming-soon inert), each chapter card is a native `<details>` whose `<summary>` is the full header (title/rail/%/count stay visible collapsed), only the resume chapter opens, hover = quiet surface wash (`hover:bg-muted`; the resume row color-mixes one step deeper), and a rotating hairline-muted `ChevronDown` joins Iconography | The locked outline shipped presentational with zero navigation — a functional regression vs the old page. Interaction is post-pick behavior layered on the frozen visual language: the component stays a server component (no "use client", no state), access stays enforced server-side on `/watch`, lesson links never sit inside the `<summary>`, and a collapse/expand-all control is banned (it would force a client component) |
| 2026-07-17 | Auth surfaces rebuilt as the cinematic warm-dark split (auth redesign Q1b, locked): `/login` + `/must-change-password` share one `AuthShell` — dark `BrandPanel` at 42% beside the light card on lg+, a slim dark wordmark strip + single column below lg | The one screen outside the player allowed to be dark: it borrows the player's already-sanctioned near-black + faint ember glow language, so the deviation is a reuse, not a new system. Mobile never spends half a 390px viewport on brand voice |
| 2026-07-17 | New `--stage-*` source tier in `:root` (`--stage` #0E0D0B, `--stage-foreground`/`--stage-muted` = the deferred dark-theme ink/muted, `--stage-border` white@10%, `--stage-glow` = dark-theme ember) + `.stage-glow` authored in `globals.css`, never in `.tsx` | The stage is always-on dark like the player, not a theme — so it lives in `:root`, not `.dark`. The glow is DESIGN's one sanctioned gradient; authoring it in CSS is exactly where the gradient guard (Rule 5) deliberately doesn't scan. `--stage-glow` is consumed only by the glow, never as text/fill |
| 2026-07-17 | Auth copy is fully Thai (auth redesign 2a — the Thai beachhead): both forms' labels, buttons, and messages; better-auth's English server strings are never rendered raw — the invalid-credentials *code* maps to a specific calm Thai line, everything else to one generic fallback | **Supersedes the 2026-07-16 Forms-phase deferral of `ChangePasswordForm`'s internals**: the warm-dark Thai shell on `/must-change-password` made the English form read as broken glass inside it. Copy and quiet polish only — the form's logic (guards, `revokeOtherSessions:false`, redirect flow) is byte-equivalent |
| 2026-07-17 | White-label brand slot: `shared/brand.ts` reads `NEXT_PUBLIC_BRAND_NAME` / `NEXT_PUBLIC_BRAND_TAGLINE` with tasteful defaults ("Online Course Platform" / "พื้นที่เรียนส่วนตัวของคุณ"); the wordmark is the auth surface's single deliberate Latin element | Q3 locked: a template serving many tutors must never hardcode a fake identity on its most-seen screen. Env-var config is cheap now, expensive to retrofit. The `BrandPanel` motif defaults to concentric rings (echoes the course-home per-lesson ring); the segmented-rail variant is built behind the `motif` prop awaiting the human eyeball pick |
| 2026-07-19 | **Supersedes the 2026-07-17 cinematic warm-dark auth split and its `--stage-*` tier**: the dark `BrandPanel` was reviewed live and rejected — too dark, the glow read as "black," the seam against the content column was too obvious. Rebuilt as a light split-screen shell instead (commit `433acf4`, "rebuild sign-in surface as a light split-screen shell, Thai-first"); `AuthShell` + `BrandPanel` now sit on this project's LIGHT tokens (`bg-background` / `text-foreground`), not `--stage-*` | The `--stage-*` source tier (`--stage`, `--stage-foreground`, `--stage-muted`, `--stage-border`, `--stage-glow`) is torn down entirely — no `--stage-*` custom property remains in `:root`. The `.stage-glow` CLASS survives unchanged in `globals.css` (still the project's one sanctioned gradient, still authored in CSS to dodge Rule 5's `.tsx` scan), but its color-mix source moved from the deleted `--stage-glow` to `var(--ember)`, the light-mode accent — so the glow now reads as a warm, airy halo on `bg-background`, not a moody spotlight on near-black |
