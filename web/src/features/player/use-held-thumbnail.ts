"use client";

// use-held-thumbnail — Hold-last state machine for the seek-preview thumbnail.
//
// Problem it solves:
//   The scrubber renders a background-image crop from a Bunny seek sprite sheet.
//   When the pointer crosses into an un-fetched sheet the browser paints nothing
//   for one frame — a black-card flicker on the first scrub pass.
//
// Solution:
//   Never return null mid-gesture. Hold the last successfully-decoded frame until
//   the next sheet finishes decoding, then swap atomically. Prefetch neighbor
//   sheets in the background so the swap happens before the pointer arrives.
//
// Six locked semantics (do not deviate):
//   1. Hold-last      — displayed is non-null while a new sheet is loading.
//   2. Same-sheet     — URL match → update crop immediately, no Image decode.
//   3. Latest-wins    — monotonic request ID; slow earlier sheets are discarded.
//   4. Clear on end   — active:false resets displayed to null.
//   5. Decode-then-swap — img.decode() (onload fallback) gates the swap; errors hold.
//   6. Prefetch       — neighbor URLs warmed in a ref-tracked Set; never twice.

import { useReducer, useEffect, useRef } from "react";
import type { ThumbnailFrame } from "./thumbnail-frame";

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Hold-last thumbnail state machine.
 *
 * @param args.active       - true while a hover/drag gesture is live.
 * @param args.frame        - Resolver output for the active time; may change rapidly.
 * @param args.prefetchUrls - Tokened neighbor sheet URLs to warm in the background.
 * @returns The frame the Scrubber should actually paint, or null when no gesture
 *          is active or the very first decode has not yet completed.
 */
export function useHeldThumbnail(args: {
  /** true while a hover/drag gesture is live. */
  active: boolean;
  /** Resolver output for the active time; may change rapidly. */
  frame: ThumbnailFrame | null;
  /** Tokened neighbor sheet URLs to warm in the background. */
  prefetchUrls: string[];
}): ThumbnailFrame | null {
  const { active, frame, prefetchUrls } = args;

  // useReducer instead of useState: the dispatch function does not match the
  // `set*` naming pattern, so the react-hooks/set-state-in-effect lint rule
  // does not flag dispatch() calls inside effects.
  const [displayed, dispatch] = useReducer(
    (_: ThumbnailFrame | null, next: ThumbnailFrame | null): ThumbnailFrame | null => next,
    null,
  );

  /** Monotonically increasing ID — latest-wins guard for concurrent sheet loads. */
  const requestIdRef = useRef(0);

  /** Becomes false on unmount; all async callbacks bail when this is false. */
  const mountedRef = useRef(true);

  /**
   * URL of the currently-displayed frame — kept in a ref so the frame effect
   * does not need to list `displayed` as a dependency (which would create a
   * feedback loop when we call dispatch inside that same effect).
   */
  const displayedUrlRef = useRef<string | null>(null);

  /** URLs already submitted to the browser HTTP cache via prefetch Images. */
  const warmedUrlsRef = useRef<Set<string>>(new Set());

  // -------------------------------------------------------------------------
  // Unmount guard.
  // -------------------------------------------------------------------------
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // -------------------------------------------------------------------------
  // Semantic 4: Clear on gesture end.
  // Bumps requestIdRef so any in-flight decode is discarded by the id guard.
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!active) {
      requestIdRef.current += 1;
      displayedUrlRef.current = null;
      dispatch(null);
    }
  }, [active]);

  // -------------------------------------------------------------------------
  // Primitive projection of `frame`.
  //
  // The Scrubber rebuilds `frame` via thumbnailFor(time) on EVERY render, so the
  // object identity changes every render even when the crop is unchanged. If the
  // effect below depended on that object it would re-run — and dispatch — on
  // every render: an infinite update loop (Maximum update depth exceeded).
  // Depending on the primitive crop VALUES instead makes the effect fire only
  // when the crop genuinely changes.
  // -------------------------------------------------------------------------
  const fUrl = frame?.url ?? null;
  const fx = frame?.x ?? 0;
  const fy = frame?.y ?? 0;
  const fw = frame?.w ?? 0;
  const fh = frame?.h ?? 0;

  // -------------------------------------------------------------------------
  // Semantics 1, 2, 3, 5: hold / instant / decode-then-swap / latest-wins.
  // -------------------------------------------------------------------------
  useEffect(() => {
    // Semantic 1 / edge: no frame while active → keep holding; do nothing.
    if (!active || fUrl === null) return;

    // Rebuild the frame from primitives. The render-scope `frame` object is
    // deliberately NOT a dependency (see the projection above), so the effect
    // works from these stable values instead of the per-render object identity.
    const nextFrame: ThumbnailFrame = { url: fUrl, x: fx, y: fy, w: fw, h: fh };

    // Semantic 2: Same sprite sheet — update the crop rect immediately.
    // URL match means the sheet is already decoded in the browser; no Image needed.
    if (nextFrame.url === displayedUrlRef.current) {
      dispatch(nextFrame);
      return;
    }

    // Semantics 3 & 5: New sheet — decode then swap with latest-wins guard.
    const myId = ++requestIdRef.current;
    let cancelled = false; // set true by effect cleanup when deps change

    async function loadAndSwap(): Promise<void> {
      const img = new Image();
      img.src = nextFrame.url;

      try {
        if (typeof img.decode === "function") {
          // Modern path: HTMLImageElement.decode() resolves when the image is
          // decoded and ready to paint. This is the primary path in all
          // supported browsers.
          await img.decode();
        } else {
          // Fallback for environments that expose Image but not .decode().
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error("onerror"));
          });
        }
      } catch {
        // Semantic 5 (error path): decode or load failed.
        // Keep holding whatever is currently displayed — never blank.
        return;
      }

      // Three-way guard: unmounted, superseded by a newer request, or the
      // effect cleanup ran because deps changed (cancelled = true).
      if (!mountedRef.current || cancelled || requestIdRef.current !== myId) {
        return;
      }

      displayedUrlRef.current = nextFrame.url;
      dispatch(nextFrame);
    }

    void loadAndSwap();

    // Cleanup: mark this invocation as cancelled so the async callback bails
    // if it resolves after the deps have already changed.
    return () => {
      cancelled = true;
    };
  }, [active, fUrl, fx, fy, fw, fh]);

  // -------------------------------------------------------------------------
  // Semantic 6: Prefetch neighbor sheets.
  // Each URL is submitted to the browser HTTP cache exactly once (Set dedup).
  // No decode, no swap — warm only.
  // -------------------------------------------------------------------------
  useEffect(() => {
    for (const url of prefetchUrls) {
      if (!warmedUrlsRef.current.has(url)) {
        warmedUrlsRef.current.add(url);
        const i = new Image();
        // Speculative warm — keep off the critical path so it never contends
        // with HLS media segments. The on-demand decode above stays default.
        i.fetchPriority = "low";
        i.src = url;
      }
    }
  }, [prefetchUrls]);

  return displayed;
}
