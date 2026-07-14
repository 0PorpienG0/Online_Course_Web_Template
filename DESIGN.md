# Design System — Refined Studio

The secure online-course platform's single source of truth for visual design.
Always read this before making any UI, type, color, spacing, or motion decision.

> Scope note: the product lives in `web/` (Next.js, React 19, Tailwind v4, shadcn +
> Base UI). The root `CLAUDE.md` "Karpathy LLM Wiki" content is stale and does not
> describe this product. This file governs design.
>
> **Canonical:** THIS file is the source of truth. `design-preview.html` is an
> exploratory sandbox (font/zero-shape switcher); its defaults were repointed to the
> canonical system but it is superseded — never treat it as the spec.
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

### Loading (next/font, in `web/src/app/layout.tsx`)
- Add `Bai_Jamjuree` and `Anuphan` from `next/font/google` with
  `subsets: ["thai", "latin"]` (Geist / Geist_Mono / Roboto already load, latin only).
- Expose as `--font-bai-jamjuree` and `--font-anuphan` CSS variables and add the
  variable classes to `<html>`.
- **Fix the cyclic bug in `globals.css`:** `--font-sans: var(--font-sans);` (line 10)
  is self-referential and silently falls back to OS sans. Wire it to the real chain:
  `--font-sans: var(--font-geist-sans), var(--font-anuphan), system-ui, sans-serif;`
  and `--font-heading:` / `--font-display:` to
  `var(--font-geist-sans), var(--font-bai-jamjuree), system-ui, sans-serif;`.

### Type scale (base 16px, ~1.25 modular, tuned to the specimen)
| Token | Size | Role |
|-------|------|------|
| `text-xs`   | 12px | labels, meta, mono strings, badges |
| `text-sm`   | 14px | secondary text, buttons, table cells |
| `text-base` | 16px | body copy |
| `text-lg`   | 18px | card titles |
| `text-xl`   | 24px | h3 / sub-headings |
| `text-2xl`  | 28px | section headings |
| `text-3xl`  | 40px | display |
| `text-hero` | `clamp(38px, 6vw, 68px)` | hero heading |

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
| **ember**   | `#BE6E2C` | primary CTA, active nav, progress, focus |
| ember-hover | `#A85F24` | primary hover |
| ember-soft  | `#F6EADB` | active-state fill, badges, focus ring |
| ember-ink   | `#8A4E1E` | ember AS TEXT on light/soft (active-row label, badge text) — passes AA |
| on-ember    | `#FFFBF6` | text on ember |
| success     | `#3E9B6C` | success states |
| warning     | `#C68A0F` | warnings (pushed yellow so it never reads as ember) |
| error       | `#C8412F` | errors |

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
  progress, focus only. Everything else is warm neutral.
- **Ember is not a small-text color.** As text on light or `ember-soft` it fails
  WCAG AA (≈3.7:1 / ≈3.4:1). Ember carries meaning via fill, bar, dot, icon, or
  focus ring; for ember-colored text use `ember-ink` (`#8A4E1E`). See Accessibility.
- **Dark mode:** raise ember lightness, keep saturation calm. Never pure black;
  the darkest surface is `#1C1A17`.
- Player stage stays near-black (`#0E0D0B`) with a faint ember radial glow.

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
- Entrances fade + small translate (≤4px). Hover on primary CTA lifts 1px.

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
- **Ember is not a small-text color on light.** `#BE6E2C` on white ≈ 3.7:1, on
  `ember-soft` ≈ 3.4:1 — both fail. Use `ember-ink` (`#8A4E1E`, ≈6.4:1 on white,
  ≈5.8:1 on ember-soft) when ember-colored text is unavoidable (active-lesson label,
  badge text); otherwise carry ember as fill/bar/dot/icon/ring.
- **Touch targets:** ≥ 44×44px for any tappable control (already the roster/list std).
- **Focus:** every interactive element shows a visible focus ring — the 3px
  `ember-soft` ring already defined. Never remove outlines without a replacement.
- **Motion:** honor `prefers-reduced-motion` — collapse entrance fade/translate and
  the 1px CTA lift to instant.
- **Language:** the app is Thai-first; set `<html lang="th">` (currently `en`) so
  assistive tech uses Thai pronunciation.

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
