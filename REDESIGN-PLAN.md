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
| 4 | **Pilot** — dashboard; extract the component layer on a rendered screen | next |
| 5 | Course outline / player chrome / player overlays | queued |
| 6 | Forms (owns the input-fill contrast fix below) | queued |
| 7 | Tables | queued |

Phases 4–7 are parallel once Phase 3's gate passes.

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
8. Render and look — the gate ← **remaining**

**Load-bearing: steps 4 and 5 stay separate commits.** They touch the same lines, so fusing is
tempting. Step 4 must produce **zero** visual change; step 5 must move **everything** ember.
Fused, a broken alias and an intended recolor are indistinguishable. Split, each has an
unambiguous expected result.

**Why 7 moved ahead of 5:** the guard's whole job is catching a half-done recolor (change
`--ember`, forget `--ember-hover`). Landing it *after* the recolor would have meant writing the
guard against an edit it never got to check. Written first it went red at 5 violations, went green
on the refactor, and then actually vetted step 5. Every commit is green in history.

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
