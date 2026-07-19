"use client";

// Lane D — presentational watermark overlay.
//
// Chrome: "Broadcast, remixed" (approved 2026-06-22). The watermark leans into
// the watermark-as-product wedge: a tiled identity MESH covers the whole frame
// (constant, hard to crop out) plus a solid identity BADGE that DRIFTS every
// ~4–6 s to a new seeded-PRNG position (drift.ts) so the motion path is unique
// per session — aiding forensic traceability.
//
// Readiness contract (fail-closed):
//   • onReady() is called exactly once after mount when identity props are
//     non-empty. It is NEVER called by default — readiness must be explicit.
//   • onError() is called (instead of onReady) when identity is absent.
//   The orchestrator gates canPlay on onReady; this component only signals.
//
// Reduced-motion:
//   • Drift repositioning is kept (security feature). The CSS transition is
//     dropped so repositioning is an instant jump instead of an animation.
//
// Timer cleanup:
//   • The setInterval is cleared in the useEffect cleanup to prevent state
//     updates on an unmounted component.

import { useEffect, useRef, useState } from "react";
import { driftPosition, DRIFT_X_MIN, DRIFT_Y_MIN } from "./drift";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WatermarkOverlayProps {
  /** Viewer's display name — shown as primary identity text. */
  name: string;
  /** Viewer's email address — shown as secondary identity text. */
  email: string;
  /** Stable masked sample ID derived from email. */
  maskedId: string;
  /**
   * Seed for the drift PRNG. Set to session.id so each session's drift
   * path is deterministic and unique to that viewer.
   */
  seed: string;
  /**
   * Called exactly once after the overlay has mounted and rendered with
   * valid identity. The orchestrator uses this to open the canPlay gate.
   */
  onReady?: () => void;
  /**
   * Called if the overlay cannot render a usable identity (both name and
   * email are empty). onReady is NOT called in this case.
   */
  onError?: () => void;
}

// ---------------------------------------------------------------------------
// Drift interval — 4–6 s. We use a fixed 5 s interval; the jitter that makes
// it appear to be "4–6 s" in practice comes from the random position values
// that make each move look different in size and direction.
// ---------------------------------------------------------------------------
const DRIFT_INTERVAL_MS = 5000;

// ---------------------------------------------------------------------------
// Mesh layout — a fixed grid of tiled identity labels. Offsetting every other
// row by half a cell gives the classic brick/diamond mesh that resists simple
// crop-and-reupload. Positions are deterministic (no randomness) so the mesh is
// stable across renders; only the badge drifts.
// ---------------------------------------------------------------------------
const MESH_ROWS = 5;
const MESH_COLS = 4;

interface MeshTile {
  left: number; // % of frame width
  top: number; // % of frame height
}

function buildMeshTiles(): MeshTile[] {
  const tiles: MeshTile[] = [];
  for (let r = 0; r < MESH_ROWS; r++) {
    const rowTop = 8 + (r * 84) / (MESH_ROWS - 1); // 8%..92%
    const rowOffset = r % 2 === 0 ? 0 : 100 / MESH_COLS / 2;
    for (let c = 0; c < MESH_COLS; c++) {
      const left = rowOffset + (c * 100) / MESH_COLS + 3;
      tiles.push({ left, top: rowTop });
    }
  }
  return tiles;
}

/** Mesh layout is constant — compute once at module load. */
const MESH_TILES = buildMeshTiles();

/** First letters of up to two name words, e.g. "Sarah Chen" → "SC". */
function initialsOf(name: string, email: string): string {
  const source = name.trim() || email.trim();
  const letters = source
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("");
  return (letters || source[0] || "?").toUpperCase();
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Presentational watermark overlay.
 *
 * Mount this component positioned absolutely over the video frame. It renders
 * the viewer's identity and drifts across the frame to deter simple cropping.
 */
export function WatermarkOverlay({
  name,
  email,
  maskedId,
  seed,
  onReady,
  onError,
}: WatermarkOverlayProps) {
  // Current drift step — incremented by the interval timer.
  const [step, setStep] = useState(0);

  // Stable ref so the interval callback always reads the current callbacks
  // without stale-closure issues.
  const onReadyRef = useRef(onReady);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onReadyRef.current = onReady;
    onErrorRef.current = onError;
  });

  // Determine whether we have a usable identity. Both name AND email must be
  // absent for this to be "empty" — a name-only or email-only identity is
  // still usable for watermarking.
  const hasIdentity = name.trim() !== "" || email.trim() !== "";

  // Signal readiness / error once on mount.
  useEffect(() => {
    if (!hasIdentity) {
      onErrorRef.current?.();
      return;
    }
    onReadyRef.current?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // ^ Intentionally empty deps: we only signal once on mount. hasIdentity is
  //   derived from props which are expected to be stable across the lifetime
  //   of this overlay instance.

  // Drift interval — advance step every DRIFT_INTERVAL_MS.
  useEffect(() => {
    if (!hasIdentity) return;

    const id = setInterval(() => {
      setStep((prev) => prev + 1);
    }, DRIFT_INTERVAL_MS);

    return () => clearInterval(id);
  }, [hasIdentity]);

  // If identity is empty, render nothing visible (fail-closed).
  if (!hasIdentity) {
    return null;
  }

  // Compute current badge drift position.
  const pos = driftPosition(seed, step);

  // Respect prefers-reduced-motion: keep the repositioning (security) but
  // drop the CSS transition so there is no animation.
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const transition = prefersReducedMotion ? "none" : "transform 0.8s ease";

  // Badge drift: `left`/`top` give the coarse anchor (avoids a 0,0 flash on the
  // first paint) and `transform: translate(...)` does the GPU-friendly motion.
  const badgeStyle: React.CSSProperties = {
    position: "absolute",
    left: `${DRIFT_X_MIN}%`,
    top: `${DRIFT_Y_MIN}%`,
    transform: `translate(${pos.xPct.toFixed(2)}%, ${pos.yPct.toFixed(2)}%)`,
    transition,
  };

  const meshLabel = `${name}${name && maskedId ? " · " : ""}${maskedId}`;
  const initials = initialsOf(name, email);

  // Wrapper carries data-testid="watermark" and contains BOTH layers, so its
  // text content includes name, email, and maskedId (E2E + unit contract).
  // Whole overlay is pointer-events:none so it never blocks the controls.
  return (
    <div
      data-testid="watermark"
      aria-hidden // Decorative — screen readers don't need to announce position shifts.
      className="pointer-events-none absolute inset-0 select-none overflow-hidden"
      style={{ zIndex: 10 }}
    >
      {/* ---- Tiled identity mesh (constant coverage) ---- */}
      <div className="absolute inset-0">
        {MESH_TILES.map((tile, i) => (
          <span
            key={i}
            className="absolute whitespace-nowrap text-[12px] font-semibold tracking-[0.05em] text-white/[0.06]"
            style={{
              left: `${tile.left}%`,
              top: `${tile.top}%`,
              transform: "rotate(-20deg)",
            }}
          >
            {meshLabel}
          </span>
        ))}
      </div>

      {/* ---- Solid identity badge (drifts) ---- single horizontal row per the
          mockup: [avatar] name maskedId. Email is kept in the DOM (sr-only) so
          the watermark's text content still carries it for the forensic / test
          contract, without adding a second visible line. */}
      <div style={badgeStyle}>
        <div className="flex items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0a0c10]/[0.62] px-[11px] py-[6px] text-[12px] leading-none text-[#eef0f4] backdrop-blur">
          <span className="grid size-5 place-items-center rounded-md bg-player-accent text-[11px] font-extrabold text-white">
            {initials}
          </span>
          <span>{name || email}</span>
          <span className="tracking-[0.03em] text-[#ff8a82] tabular-nums">
            {maskedId}
          </span>
          {/* Email retained for traceability + test contract, visually hidden. */}
          {name && email ? <span className="sr-only">{email}</span> : null}
        </div>
      </div>
    </div>
  );
}
