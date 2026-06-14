"use client";

// Lane D — presentational watermark overlay.
//
// Renders a single absolutely-positioned identity block over the video frame.
// Drifts every ~4–6 s to a new position derived from a seeded PRNG (drift.ts)
// so the movement pattern is unique per session — aiding forensic traceability.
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

  // Compute current position.
  const pos = driftPosition(seed, step);

  // Respect prefers-reduced-motion: keep the repositioning (security) but
  // drop the CSS transition so there is no animation.
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const transition = prefersReducedMotion ? "none" : "transform 0.8s ease";

  // We use `left` + `top` as percentage anchors and then fine-tune with
  // `transform: translate(...)`. Using `left`/`top` for the coarse position
  // avoids the overlay starting at 0,0 during the first paint before the
  // initial step renders, while keeping the GPU-accelerated translate for
  // smooth motion on subsequent steps.
  //
  // Practical note: left=0, top=0 + translate(xPct%, yPct%) gives the same
  // visual result as left=xPct%, top=yPct%, but the translate form benefits
  // from GPU compositing and does not trigger layout.
  const style: React.CSSProperties = {
    position: "absolute",
    left: `${DRIFT_X_MIN}%`,
    top: `${DRIFT_Y_MIN}%`,
    transform: `translate(${pos.xPct.toFixed(2)}%, ${pos.yPct.toFixed(2)}%)`,
    transition,
    // Pointer events disabled so the watermark never interferes with controls.
    pointerEvents: "none",
    // Ensure the block is always on top of other absolutely-positioned children.
    zIndex: 10,
  };

  return (
    <div
      data-testid="watermark"
      style={style}
      className="rounded-md bg-background/70 px-2 py-1 text-right text-[0.7rem] leading-tight text-muted-foreground backdrop-blur select-none"
      aria-hidden // Decorative — screen readers don't need to announce position shifts.
    >
      {/* Primary identity line: name · email */}
      <span>
        {name}
        {name && email ? " · " : ""}
        {email}
      </span>
      {/* Masked sample ID on a second line */}
      <br />
      <span>{maskedId}</span>
    </div>
  );
}
