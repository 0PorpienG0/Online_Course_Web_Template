# UI Redesign — Plan

The redesign's durable plan of record. `DESIGN.md` says what the system *is*; this file says
how we get there and why the sequence is what it is.

**Method (locked):** validate the design system by building one real screen, not by desk audit.
Documents don't fail — screens do. The dashboard is the pilot; the deliverable is the missing
component layer.

## Phases

| Phase | Name | State |
|-------|------|-------|
| 3 | **Foundation** — tokens, context layer, enforcement | in progress |
| 3.5 | **Kit board** — `shared/ui` primitives + specimens on a real gated route | in review |
| 4 | **Pilot** — dashboard; extract the component layer on a rendered screen | next — **a gate, not a peer** |
| 5 | Course outline / player chrome / player overlays | queued |
| 6 | Forms (owns the input-fill contrast fix below) | queued |
| 7 | Tables | queued |

**Phase 4 gates 5–7; 5, 6 and 7 are parallel with each other once Phase 4 lands.**

> This line previously read "Phases 4–7 are parallel once Phase 3's gate passes." That was
> **wrong and self-contradicting**, and it is corrected here rather than deleted so nobody
> re-derives it. Phase 4 is the pilot whose entire deliverable is the component layer that
> 5–7 consume. Run them alongside 4 and they cannot consume a layer that does not exist yet,
> so they independently re-decide the same primitives — the exact divergence the kit board's
> Q6 promoted `badge.tsx` to prevent. It also destroys the pilot's falsifiability: the pilot
> exists to find out *whether the system works*, and you cannot stake three parallel phases
> on an answer you have not received.

---

## Phase 3 — the six locked decisions

Grilled 2026-07-15. These are **decided**; do not re-open them.

### Q1 — Primary button contrast → darken `ember`
`on-ember` (`#FFFBF6`) is already white and cannot lighten, so fixing the 3.74:1 primary button
*requires* moving the brand color. Phase 3 was never mechanical repair.

| Token | From | To | Result |
|---|---|---|---|
| `--ember` | `oklch(0.616 0.128 56.25)` (`#BE6E2C`) | `oklch(0.559 0.119 55.48)` (`#A85F24`) | 4.71:1 **PASS** |
| `--ember-hover` | `oklch(0.559 0.119 55.48)` | `oklch(0.508 0.108 54.41)` (`#94521F`) | — |

`#A85F24` was already approved as `ember-hover` on 2026-07-14, so this is a promotion, not a new
color choice — it keeps the system's "one ember" promise.

Accepted consequence: `ember-ink` stays and is now only 1.36:1 from `ember` — near-identical
siblings. Noted, not acted on. The alternative (lighten `ember-soft` until the new ember passes
as text on it, letting `ember-ink` be deleted) was **tested and falsified**: it requires
`ember-soft` → `#FBF6EF`, which is 1.03:1 against `bg` — no longer a visible tint.

**Found while executing (the grill did not predict this):** darkening ember changed *which
contrast rules are true*. Measured against the shipped tokens:

| Text color | on `surface` #FFFFFF | on page `bg` #FBFAF8 | on `ember-soft` #F6EADB |
|---|---|---|---|
| `ember` #A85F24 | 4.85 **PASS** | 4.65 **PASS** | 4.09 **FAIL** |
| `ember-ink` #8A4E1E | 6.58 PASS | 6.31 PASS | 5.55 PASS |

So `DESIGN.md`'s blanket "ember is never a small-text color" is retired — it now passes on
`surface` and `bg`. It still fails on `ember-soft`, which is precisely where ember-colored text
lands (badges, active-row labels), so `ember-ink` keeps its job for a narrow measured reason
instead of a blanket one. "Carry ember as fill" survives as the *taste* rule it always really
was ("one ember"), no longer propped up by a contrast failure. Don't let a future reader
re-derive the old blanket rule from the old numbers.

### Q2 — Token vocabulary → two-tier reference graph
`--ember` is the **source**; the shadcn names are the **consumption layer**:

```css
--primary: var(--ember);
--ring: var(--ember);
--sidebar-primary: var(--ember);
--sidebar-ring: var(--ember);
```

Components keep writing `bg-primary` — **zero churn**.

Driver: the ember value is copy-pasted into 5 independent literals and `ember-ink` into 3.
Changing ember today means 5 hand-edits with no miss-detection.

This also defuses the `--muted` trap for free (shadcn `--muted` is a *surface*; DESIGN `muted` is
*text*). The trap needs two vocabularies in the *consumption* layer; this design has one. Nobody
ever writes `text-muted`.

### Q3 — Type scale → delete the override now, extract in Phase 4
`DESIGN.md`'s scale table is **deleted, not implemented**. Zero code change; Tailwind's
`text-xl`=20px stands. Phase 4's pilot pulls out `PageTitle` / `SectionHeading` demand-driven and
decides sizes **on a rendered screen**.

The scale was designed, tabled, and never rendered — deleting an untested guess costs nothing real.

### Q4 — Enforcement → vitest source-scan test (`design-system.test.ts`)
- **Rule 1 (the important one):** the ember oklch literal appears **exactly once** in
  `globals.css`. This guards the Q2 invariant, which has no other guard and which ESLint
  structurally cannot see (it does not parse CSS).
- **Rule 2:** numbered-palette ban, excluding `features/player/**` (out of `DESIGN.md` scope) and
  test files. Straight to **error** — no warn phase, no baseline, no ratchet.
- **No white/black rule**, now or later. Its hits are legitimate.

Why not ESLint: this codebase's one real violation lived in a
`const METER_FILL_CLASS: Record<string, string>`, not a JSX attribute. A `className` AST rule
sails straight past it.

### Q5 — Context layer → single source + pointer
`AGENTS.md` becomes the sole source; `CLAUDE.md` becomes the single line `@AGENTS.md`
(`web/CLAUDE.md` already proves the pattern). Then `AGENTS.md` is edited **once** to:
1. state what the product is and that it lives in `web/`;
2. point at `DESIGN.md` as governing all visual decisions;
3. reframe the wiki **from job to reference** — keep "read `wiki/index.md` first", drop "ingest
   sources and compile articles".

`web/CLAUDE.md`'s 7-line design-system block stays; the redundancy is deliberate.

### Q6 — Exit gate → render and look, gating on suite + build green
Phase 3 produces only documents and tokens, so it is **unfalsifiable by construction**. It ends by
driving the running app and confirming the new ember reads right on existing screens (CTA, active
nav, progress bar, focus ring). Not judging composition — that is Phase 4's job.

Without this gate a broken foundation first surfaces during the Phase 4 pilot, where it gets
misattributed to the pilot's *composition* and discredits the pilot method itself.

---

## Phase 3 — execution order

1. ~~Fast-forward `main`~~ ✅
2. ~~Delete `design-preview.html`~~ ✅
3. ~~Context layer per Q5~~ ✅
4. ~~**Token refactor per Q2 with the value UNCHANGED**~~ ✅ pixel-identical
5. ~~**Then** change the ember value per Q1~~ ✅
6. ~~`DESIGN.md` v1.1~~ ✅
7. ~~The enforcement test per Q4~~ ✅ — **landed between 4 and 5**, not after 6
8. Render and look — the gate ← **superseded by the Phase 3.5 kit board** (see below)

**Load-bearing: steps 4 and 5 stay separate commits.** They touch the same lines, so fusing is
tempting. Step 4 must produce **zero** visual change; step 5 must move **everything** ember.
Fused, a broken alias and an intended recolor are indistinguishable. Split, each has an
unambiguous expected result.

**Why 7 moved ahead of 5:** the guard's whole job is catching a half-done recolor (change
`--ember`, forget `--ember-hover`). Landing it *after* the recolor would have meant writing the
guard against an edit it never got to check. Written first it went red at 5 violations, went green
on the refactor, and then actually vetted step 5. Every commit is green in history.

---

## Phase 3.5 — the kit board, and how it discharges step 8

The kit board (`app/(app)/admin/kit/`, unlisted, inheriting `AdminLayout`'s gate) plus the
`shared/ui` primitives it pulled out — `badge.tsx`, `empty-state.tsx`, and the `button.tsx` /
`input.tsx` / `--primary-hover` changes it forced — **supersede Phase 3's step-8 "render and
look" gate.** Step 8 was a spot-check of four things on existing screens; the board renders
every primitive on a real gated route, which is strictly stronger.

**The condition on that supersession is that a human actually opened it in a browser.** A board
nobody looked at discharges nothing. Phase 4 does not start until that review lands as a commit.

**Phase 4 consumes Phase 3.5's output** (`EmptyState`, `Badge`, the button/input contracts), so
3.5 must be committed before 4 begins. This is the one hard ordering constraint in the redesign
right now.

---

## Phase 4 — the pilot. Locked 2026-07-15.

**What it is:** build the dashboard for real, treat every question it raises as a bug in the
system, and let the screen pull the component layer out of itself. The dashboard is
*shell + screen* — the sidebar is part of the pilot, not context around it.

### The three variants exist to settle a live contradiction

`redesign-strategy` Q6(a) called for three variants differing in *arrangement* (hero-led /
grid-led / list-led) on frozen tokens. That is not an open-ended aesthetic exploration. It
resolves a **real doc-vs-code conflict**, found 2026-07-15:

- **`DESIGN.md`'s Screen Hierarchy table says** the dashboard's primary element is the
  **course grid**, secondary is a **"Welcome heading"**, tertiary is the stat strip.
- **The shipped code has no welcome heading at all.** It has a `min-h-48` **hero** with a
  thumbnail, a scrim, and the page's only CTA — unambiguously the loudest thing on screen.

The doc specifies grid-led. The build is hero-led. One of them is wrong, and the variants are
how we find out which. Do not let a future reader recast this as taste.

### Q4 — variants are REAL routes on a seeded-student fixture

Not HTML prototypes. `kit-board` Q1(b) settled that wireframes cannot verify — a wireframe
would have drawn 44px buttons while `button.tsx` sat at `h-10`. Three HTML prototypes are
wireframes wearing a costume and hit the same wall. Q6(a)'s reasoning survives; it inherits
Q1(b)'s "real route or it cannot verify."

Fixture follows the `kit/_fixtures.ts` pattern (plain data, no JSX, long wrapping Thai titles,
the one-enrollment case, missing thumbnails) — but it is a **different shape**: it must satisfy
the real typed props that `DashboardHero` / `CourseCard` / `StatStrip` already take, since the
variants render the real components.

### Q6 — the variant board lives at `(app)/kit/dashboard/`, NOT under `/admin/kit/`

**The kit board's route choice is structurally wrong for a composition pilot.** `kit-board`
Q4 knowingly accepted being "boxed in `AdminLayout`'s `max-w-5xl` + admin chrome" — fine for
primitives, fatal here:

| | Real dashboard | Under `AdminLayout` |
|---|---|---|
| Width | `max-w-6xl` (1152px); `DESIGN.md` says 1120px | **`max-w-5xl` (1024px)** |
| Shell | `AppSidebar` — *part of the pilot* | **admin header + admin nav** |

Width *is* composition. Judging hero-led vs. grid-led at the wrong width, under the wrong
shell, with a competing header, measures nothing.

So: `(app)/kit/dashboard/page.tsx` — real `AppSidebar`, real width, inheriting the `(app)`
group's `requireSession` gate (that group is auth-gated by construction ⇒ still zero new auth
code) **plus a page-level `if (!isStaff) redirect("/")`**, reusing the `resolveIsStaff` helper
`(app)/layout.tsx` already calls.

**Carry-over trap:** the unlisted guard does **not** follow it. `kit-surface.test.ts` asserts on
`startsWith("/admin/kit")`, so the new route needs its own one-line guard test.

**Not a breach of `kit-board` Q5(b)'s fixture freeze.** That freeze existed to stop a 6-way
merge conflict when chunks ran parallel; Q3 above makes Phase 4 a solo gate, and this is a new
file that never touches `kit/page.tsx`.

### Q5 — the two inherited debts are in scope, because they are one bug

Phase 3 deferred two items to Phase 4 *by name*: the type scale (Q3) and the stat-strip
hierarchy violation. Both are "**no component owns heading size**." Fixing one hands you the
other. This does not violate Q5(b)'s demand-driven rule — 25 usages of one copy-pasted triple
across 23 files is not a supply-side guess, it is the strongest measured demand in the codebase.

**Measured on the dashboard, 2026-07-15 — the collision is collapsed hierarchy, not just
copy-paste.** Three different levels render *pixel-identically*:

| Element | Class |
|---|---|
| Hero course title (`h2`) | `text-2xl font-semibold tracking-tight` |
| "Your courses" section heading (`h2`) | `text-2xl font-semibold tracking-tight` |
| Stat **value** (`dd`, `stat-strip.tsx`) | `text-2xl font-semibold tracking-tight` |

`DESIGN.md` says stats are tertiary and must be quieter. They are identical to the section
heading. The doc's one falsifiable claim — "stats inform, they don't lead" — is measurably
false today.

**Also found: the populated dashboard has no `<h1>` at all.** The only `h1` in the dashboard
feature is in `dashboard-empty-state.tsx` (`text-xl`). Zero enrollments ⇒ you get an `h1`;
*having* courses ⇒ the page starts at `h2`. An a11y gap and the missing-component-layer bug in
its purest form.

### The real gate — the deceleration curve

`PageTitle` / `SectionHeading` are pre-justified above. **If the dashboard extracts a third and
fourth primitive nobody predicted, that is the system talking — a finding, not a nuisance.**
Record it. If screen 12 still extracts, the system is wrong; stop and find out why.

---

## Measured facts (2026-07-15) — these supersede older notes

- **In-scope numbered-palette violations = 1**, not 15. The survivor is `player-core.tsx`
  (`bg-yellow-500/80`), inside the out-of-scope player. This killed the planned "lint warn→error
  ratchet" — it was designed around a backlog that no longer exists.
- **`success` 3.44:1 is a phantom. Do not redesign green.** `bg-success` is used once, as a meter
  *fill*; `--success-foreground` is consumed by nothing. As a bar against `bg` it is 3.29:1 —
  passing.
- **`warning` 2.98:1 is doc-only.** Code already pairs it with `ink` at 4.99:1.
- **`--input` = `--border` = 1.23:1 against `bg` is a real WCAG 1.4.11 failure** on a control. It
  is unfixable via the border — even a muddy `#A79C8B` reaches only 2.59:1. The fix is giving the
  input a *fill* distinct from the page (today it is `bg-background` on a `bg-background` page).
  **Deferred to Phase 6 (Forms).**
- **`DESIGN.md`'s vocabulary is used in zero components.** `bg-surface` 0, `text-ink` 0,
  `bg-ember` 1, `text-ember` 1. The app speaks shadcn: `text-muted-foreground` 99,
  `border-border` 51, `bg-background` 34, `bg-muted` 30, `bg-primary` 12. This is *why* Q2 makes
  shadcn the consumption layer rather than migrating components.
- **The type-scale collision is exactly 3 tokens / 25 usages / 23 files**, and all 25 are the same
  copy-pasted triple — `text-3xl font-semibold tracking-tight` on 13 `<h1>`s, `text-xl …` on 9,
  `text-2xl …` on 3. It is the missing component layer in miniature.
- **Live Screen-Hierarchy violation:** `stat-strip.tsx` renders a stat *value* at the same
  triple/size as the dashboard heading, while `DESIGN.md` says stats must be quieter. **Let the
  Phase 4 pilot surface this — do not pre-fix it.**
- **No hex/oklch fork exists.** An independent converter reproduced `globals.css`'s oklch values
  to the digit.

## Deferred, with an owner

| Item | Owner |
|---|---|
| Input fill vs. page (the 1.23:1 border) | Phase 6 — Forms |
| Stat-strip vs. heading hierarchy | Phase 4 — Pilot |
| `player-core.tsx` `bg-yellow-500/80` | Out of `DESIGN.md` scope; player has its own system |
| `ember` / `ember-ink` near-identical siblings | Noted; revisit only if it reads wrong |
| App-wide dark theme | Post-v1 |
