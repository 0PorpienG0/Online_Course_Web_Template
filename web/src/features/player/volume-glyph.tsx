import type React from "react";

// Lane D — VolumeGlyph: the shared three-state speaker icon.
//
// Single source of truth for the volume glyph, imported by both the control-bar
// mute button and the VolumeFlash HUD so the two can never drift. The shape is
// retraced from the user's reference image (2026-06-23): a bold, round-cornered
// speaker (filled box + cone) with up to two thick sound-wave arcs.
//
// Three states (decision D-UI), split on even halves:
//   muted or 0   → X
//   0   < v ≤ ½  → level 1 (inner arc)
//        v > ½   → level 2 (both arcs)

const SPEAKER_BODY = "M11 5 6 9 2 9 2 15 6 15 11 19z";
const WAVE_INNER = "M15 9a4.5 4.5 0 0 1 0 6";
const WAVE_OUTER = "M18 6.5a8.5 8.5 0 0 1 0 11";
const MUTE_X = "M16.5 9.5l5 5M21.5 9.5l-5 5";

// Bold weight so the arcs and rounded body read like the reference glyph.
const STROKE = 2.4;

/** Arc paths for a (muted, volume) state — the three buckets in one place. */
function wavesFor(muted: boolean, volume: number): string[] {
  if (muted || volume === 0) return [];
  if (volume <= 1 / 2) return [WAVE_INNER];
  return [WAVE_INNER, WAVE_OUTER];
}

export function VolumeGlyph({
  muted,
  volume,
  className = "size-5",
}: {
  muted: boolean;
  volume: number;
  /** Sizing class; control-bar renders size-5, the HUD size-6. */
  className?: string;
}): React.JSX.Element {
  const silent = muted || volume === 0;
  // Padded viewBox (the art is 0..24) shrinks the glyph within its box so it sits
  // a touch smaller than its 24-unit neighbours without changing the slot.
  return (
    <svg className={className} viewBox="-2.5 -2.5 29 29" fill="currentColor" aria-hidden>
      {/* Round-joined stroke softens the polygon corners into the bold, rounded body. */}
      <path
        d={SPEAKER_BODY}
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {silent ? (
        <path d={MUTE_X} fill="none" stroke="currentColor" strokeWidth={STROKE} strokeLinecap="round" />
      ) : (
        wavesFor(muted, volume).map((d) => (
          <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth={STROKE} strokeLinecap="round" />
        ))
      )}
    </svg>
  );
}
