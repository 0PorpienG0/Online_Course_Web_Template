// ---------------------------------------------------------------------------
// panel-surface.ts — the ONE shared surface recipe for the player's
// bottom-sheet / menu-panel: the chapters list, the speed panel, and the
// settings gear (root + quality/skip/shortcuts sub-panels).
//
// Both rendering paths — the anchored popover in control-bar.tsx (non-touch
// or fullscreen) and the portalled BottomSheet in bottom-sheet.tsx (touch +
// windowed) — read their container/row/divider classes from HERE instead of
// each carrying its own copy-pasted class string. That fixed a real bug: the
// two copies (control-bar.tsx's `menuPanel` const and bottom-sheet.tsx's card
// className) had already drifted apart in small ways before this file
// existed.
//
// Variants (`?sheetVariant=v1|v2|v3` on /watch/[lessonId], read in
// control-bar.tsx via useSearchParams and threaded down as a prop — this
// file has no knowledge of the URL): three genuinely different recipes
// along opacity/blur, border, corner radius, shadow depth, divider strategy
// (hairline vs spacing-only vs per-row), and whether the active/selected row
// gets a filled highlight or stays text-only. All three stay inside the
// --player-* token vocabulary (globals.css) — no new hex literals, no
// numbered Tailwind palette classes (design-system.test.ts Rule 7 scans this
// directory for the four retired literals; Rule 2's numbered-palette ban is
// being phased in here too, so don't lean on un-numbered "white"/"black" as
// a loophole beyond the existing hover-state usage already in control-bar.tsx).
// ---------------------------------------------------------------------------

export type SheetVariant = "v1" | "v2" | "v3";

const VARIANTS: readonly SheetVariant[] = ["v1", "v2", "v3"];

/**
 * Reads the `?sheetVariant=` query value, defaulting to "v1" for an absent
 * or unrecognized value (never throws on garbage input).
 */
export function resolveSheetVariant(raw: string | null | undefined): SheetVariant {
  return (VARIANTS as readonly string[]).includes(raw ?? "")
    ? (raw as SheetVariant)
    : "v1";
}

/**
 * The panel's own container/card surface: radius, fill, border, blur, and
 * shadow. Consumed by BOTH the anchored popover (a plain absolutely
 * positioned div in control-bar.tsx) and the portalled BottomSheet's card
 * (via its `className` prop, merged over shared/ui/bottom-sheet.tsx's neutral
 * default skin with `cn`/twMerge) — width, position, and safe-area insets
 * stay call-site concerns, not part of this string.
 */
export function panelSurfaceClassName(variant: SheetVariant): string {
  switch (variant) {
    case "v2":
      // "Hairline glass" — deliberately revisits the frosted-glass option the
      // chrome had moved away from on 2026-06-23 (see the speed-panel comment
      // in control-bar.tsx). Argument FOR it here: the video behind the panel
      // is often bright, and a real blur quiets that noise better than a flat
      // fill can; the hairline border gives the panel a defined edge instead
      // of floating over the frame with nothing marking where it ends.
      return "rounded-[10px] border border-player-border bg-player-surface/60 text-player-ink shadow-[0_8px_30px_rgba(0,0,0,0.35)] backdrop-blur-md backdrop-saturate-150 select-none [-webkit-touch-callout:none]";
    case "v3":
      // "Elevated card" — chunkier, touch-friendly radius and the deepest
      // shadow of the three, plus a subtle inset ring standing in for a lit
      // top edge (a common "physical panel" dark-UI cue) instead of a flat
      // border. No blur — the ring + shadow alone carry the elevation.
      return "rounded-[20px] border-none bg-player-surface/90 text-player-ink shadow-[0_20px_60px_rgba(0,0,0,0.6)] ring-1 ring-inset ring-white/[0.06] select-none [-webkit-touch-callout:none]";
    case "v1":
    default:
      // "Flat quiet" — the shipped 2026-06-23 decision: flat translucent
      // fill, no blur, no border; a soft deep shadow alone defines the edge.
      // Cheapest to render, most legible over bright video.
      return "rounded-[14px] border-none bg-player-surface/80 text-player-ink shadow-[0_16px_50px_rgba(0,0,0,0.5)] select-none [-webkit-touch-callout:none]";
  }
}

/** Base row class shared by every menuitem/menuitemradio button in the panel. */
function baseRowClassName(variant: SheetVariant): string {
  switch (variant) {
    case "v2":
      // Every row gets its own hairline underneath (last row excepted) — a
      // fully-ruled list, distinct from v1's single structural divider.
      return "flex w-full items-center justify-between px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07] min-h-[44px] border-b border-player-border last:border-b-0";
    case "v3":
      // Zero hairlines anywhere — rows are separated by spacing alone.
      return "flex w-full items-center justify-between rounded-[10px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07] min-h-[44px] mb-1 last:mb-0";
    case "v1":
    default:
      return "flex w-full items-center justify-between rounded-[7px] px-[11px] py-[9px] text-left text-[13px] cursor-pointer transition-colors hover:bg-white/[0.07] min-h-[44px]";
  }
}

/** Extra classes applied only when the row is the active/selected one. */
function activeRowClassName(variant: SheetVariant): string {
  switch (variant) {
    case "v2":
      // Neutral filled highlight — a visible pill, not just a text-color change.
      return "bg-player-border text-white";
    case "v3":
      // Brand-tinted fill — ties the active row to --player-accent, echoing
      // DESIGN.md's "one ember accent used sparingly" outside the light theme.
      return "bg-player-accent/15 text-player-ink font-semibold";
    case "v1":
    default:
      // Quiet: text turns white, no fill at all.
      return "text-white";
  }
}

/** Full row class: base recipe + the active-state treatment when selected. */
export function panelRowClassName(variant: SheetVariant, active: boolean): string {
  const base = baseRowClassName(variant);
  return active ? `${base} ${activeRowClassName(variant)}` : base;
}

/**
 * Structural single-divider element — e.g. between the root chooser rows and
 * the "Keyboard shortcuts" row, or between a sub-panel's back-button row and
 * its option list. Returns `null` when the variant already expresses row
 * separation another way (v2's per-row hairline, v3's spacing-only), so the
 * caller renders nothing rather than a redundant/contradictory line.
 */
export function panelDividerClassName(variant: SheetVariant): string | null {
  return variant === "v1" ? "mx-1.5 my-[5px] h-px bg-player-border" : null;
}
