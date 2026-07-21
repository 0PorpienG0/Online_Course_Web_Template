import { brand } from "@/shared/brand";

// The "studio" side of the split login screen. Originally built as a
// cinematic near-black stage (auth redesign Q1b), borrowing the video
// player's sanctioned dark language. The user reviewed that live and
// rejected it — too dark, the glow read as "black", the seam against the
// content column was too obvious. Relit per the auth relight's locked
// decisions:
//
//   1. Keep the split/brand-panel concept, but on this project's LIGHT
//      design tokens (bg-background / text-foreground), not the dark
//      --stage-* tier. The dark treatment is replaced, not duplicated
//      alongside a second light family.
//   3. No background color of its own. This root paints nothing but the
//      glow overlay — it sits on the exact same bg-background AuthShell's
//      root now declares, so the desktop panel and the content column read
//      as one continuous surface, not two flatly-colored siblings.
//   4. The glow stays (the "special screen" ambition), but goes pale/warm.
//      `.stage-glow` (globals.css) is the same CLASS as before — only its
//      color-mix source moved from the dark `--stage-glow` to the light
//      `--ember` token, so this file's reference to the class name is
//      unchanged even though what it paints is now airy, not moody.
//
// Presentational and server-safe: no "use client", no hooks, no state. The
// glow itself lives in globals.css as `.stage-glow` (a raw CSS radial-
// gradient), never here — design-system.test.ts Rule 5 bans gradient strings
// in .ts/.tsx outside features/player/, and this is features/auth/.
//
// Single composition. The round-2/round-3 auth panel review board (this
// file's former "b"/"c" alternate arrangements and its "d"/"e"/"f" dark-glass
// "swing" compositions in brand-panel-swing-1/2/3.tsx) was rejected wholesale
// by the user and deleted; what remains below is the as-built baseline the
// board judged against, now relit.
//
// STATIC. Never add a transition/animation class here or to the motif — the
// brief and DESIGN.md's watermark precedent ("recede, don't announce") both
// call for stillness. (globals.css also reserves `.stage-grain` texture and
// `animate-stage-drift`/`-pulse` motion for a possible future pass on the
// glow layer specifically — a defensible, motion-safe:-gated exception to
// this STATIC rule if a later task wants it; not wired in here, to keep this
// relight's risk surface small.)

type BrandPanelMotif = "rings" | "rail";
// "corner" = the as-built compact accent — this composition's only variant.
// "edge" was the deleted "b" composition's full-height rescale; RingsMotif/
// RailMotif still implement both (a later task decides if "edge" survives),
// but nothing here calls it anymore.
type BrandPanelMotifVariant = "corner" | "edge";

interface BrandPanelProps {
  motif?: BrandPanelMotif;
}

// Default: "rings". Both motifs are built for a human to eyeball side by
// side, but rings is the more defensible default: it echoes the per-lesson
// radial progress ring on the course-home outline the student is about to
// land on after signing in, so the brand panel foreshadows the *course*
// experience. The segmented "rail" instead echoes the player's chapter
// scrubber — a screen with no relationship to login (nobody is scrubbing
// video here). Rings ties backward to the destination; rail would borrow a
// vocabulary from three clicks away.
const DEFAULT_MOTIF: BrandPanelMotif = "rings";

function RingsMotif({ variant = "corner" }: { variant?: BrandPanelMotifVariant }) {
  const isEdge = variant === "edge";

  // Corner: concentric hairline circles, quietly overflowing the
  // lower-right corner rather than centered — "quiet geometry", not a badge
  // or a logomark.
  //
  // Edge (currently unused — kept for a possible future composition): the
  // same rings, rescaled in vh so they reliably exceed the panel's own
  // height regardless of viewport, and re-centered on the right edge so the
  // outermost rings' top/bottom arcs run past the panel's edges and get
  // cropped by the root's overflow-hidden — reading as a full-height accent
  // instead of an anchored corner badge.
  const diameters = isEdge ? [90, 120, 150] : [96, 156, 216, 276];
  const sizeUnit = isEdge ? "vh" : "px";

  return (
    <div
      data-motif="rings"
      data-motif-variant={variant}
      aria-hidden="true"
      className={
        isEdge
          ? "pointer-events-none absolute top-1/2 -right-32 -translate-y-1/2 sm:-right-44"
          : "pointer-events-none absolute -right-20 -bottom-20 h-72 w-72"
      }
    >
      {diameters.map((size) => (
        <div
          key={size}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-border"
          style={{ width: `${size}${sizeUnit}`, height: `${size}${sizeUnit}` }}
        />
      ))}
    </div>
  );
}

function RailMotif({ variant = "corner" }: { variant?: BrandPanelMotifVariant }) {
  const isEdge = variant === "edge";

  // Corner: a compact segmented hairline rail, vertically centered against
  // the right edge. Unequal segment lengths so it reads as deliberate marks
  // rather than a progress bar (which would wrongly imply the login screen
  // tracks completion of something).
  //
  // Edge (currently unused — kept for a possible future composition): more,
  // taller segments stretched across `inset-y-10` (near the panel's full
  // height, inset from top/bottom) instead of a small centered cluster —
  // same "deliberate marks" language, just given more vertical room.
  const segmentHeights = isEdge ? [64, 40, 96, 32, 128, 40, 96, 32, 64] : [48, 24, 24, 40, 24, 32, 24];

  return (
    <div
      data-motif="rail"
      data-motif-variant={variant}
      aria-hidden="true"
      className={
        isEdge
          ? "pointer-events-none absolute inset-y-10 right-10 flex flex-col items-center justify-between sm:right-14"
          : "pointer-events-none absolute top-1/2 right-10 flex -translate-y-1/2 flex-col items-center gap-3 sm:right-14"
      }
    >
      {segmentHeights.map((height, index) => (
        <span
          // eslint-disable-next-line react/no-array-index-key -- static, order-only list
          key={index}
          className="w-px bg-border"
          style={{ height }}
        />
      ))}
    </div>
  );
}

export function BrandPanel({ motif = DEFAULT_MOTIF }: BrandPanelProps) {
  // The as-built composition: wordmark top, tagline bottom, motif in the
  // compact corner variant. Relit onto bg-background/text-foreground; the
  // `.stage-glow` class name is unchanged (see file header) even though its
  // CSS now paints a pale, warm glow instead of a moody dark one.
  return (
    <div className="stage-glow relative flex h-full flex-col justify-between overflow-hidden bg-background p-10 text-foreground sm:p-14">
      <span className="font-display text-sm font-semibold tracking-[0.2em] text-foreground uppercase">
        {brand.name}
      </span>

      {/* A <p>, not a heading: the page's real <h1> is the sign-in card's
          heading — the tagline is brand voice, not document structure. */}
      <p className="max-w-md font-display text-3xl leading-[1.2] font-medium tracking-tight text-foreground sm:text-4xl">
        {brand.tagline}
      </p>

      {motif === "rings" ? <RingsMotif /> : <RailMotif />}
    </div>
  );
}
