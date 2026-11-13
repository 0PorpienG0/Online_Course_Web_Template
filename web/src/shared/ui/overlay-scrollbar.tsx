"use client";

// OverlayScrollbar — a custom JS-driven scrollbar thumb over a scroll
// container whose NATIVE scrollbar is hidden (design decision 6, watch-shell
// rail). Explicitly not the simpler `scrollbar-width: thin` styling option —
// that keeps the browser's own scrollbar and just recolors it; this replaces
// it entirely with a self-drawn thumb+track so its look is fully controlled
// by the design system (warm-stone neutrals here, not ember — a scrollbar is
// UI chrome, not a CTA/active-state/progress signal, so DESIGN.md's "ember is
// rare and meaningful" restraint keeps it off this component).
//
// Self-contained and reasonably reusable (bottom sheets / the admin tree were
// floated as other plausible consumers, but wiring THEM up is explicitly out
// of scope here — only the watch-shell rail consumes this today).
//
// Geometry: `computeThumbMetrics` is the pure sizing/position math, kept
// separate from the DOM so it can be unit-tested directly (jsdom never
// computes real layout — scrollHeight/clientHeight always read 0 on a bare
// node — matching scrubber.tsx's `previewCardLeft` precedent for exporting
// pure math jsdom can't verify through a rendered DOM measurement).
//
// Recompute triggers:
//   - mount (initial measurement) + window resize (viewport's own height can
//     change on breakpoint/layout shifts).
//   - the container's native `scroll` event (position changes).
//   - a ResizeObserver on the viewport itself, guarded for environments
//     without it (jsdom): the SCROLLABLE CONTENT's size can change with no
//     scroll or window-resize event at all (e.g. the rail's independently
//     collapsible per-chapter sections). This is thumb-sizing math internal
//     to this component -- a different concern from design decision 5's "no
//     ResizeObserver" ban, which is specifically about NOT syncing the
//     player's height into the rail's height from the OUTSIDE.
//
// Drag: pointer-driven, using the same `setPointerCapture?.()` optional-
// chaining idiom as scrubber.tsx (jsdom has no pointer-capture APIs; the `?.`
// means tests exercise the drag math without needing them to exist).

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { cn } from "@/shared/utils/cn";

export interface ThumbMetrics {
  /** Thumb height as a percentage of the track (0, 100]. */
  sizePct: number;
  /** Thumb's top offset as a percentage of the track [0, 100). */
  offsetPct: number;
}

/**
 * Pure thumb-sizing math. Thumb height is the viewport/content ratio; thumb
 * offset is the scroll fraction scaled by the room the thumb has left to
 * travel (track height minus thumb height — a full-height thumb can't move).
 * Returns null when there's nothing to scroll (content fits, or the viewport
 * hasn't been measured yet) — callers hide the thumb+track entirely then,
 * same as a real scrollbar showing nothing on a page that doesn't overflow.
 */
export function computeThumbMetrics(dims: {
  scrollHeight: number;
  clientHeight: number;
  scrollTop: number;
}): ThumbMetrics | null {
  const { scrollHeight, clientHeight, scrollTop } = dims;
  if (clientHeight <= 0 || scrollHeight <= clientHeight) return null;

  const sizePct = (clientHeight / scrollHeight) * 100;
  const maxScrollTop = scrollHeight - clientHeight;
  const offsetPct = maxScrollTop > 0 ? (scrollTop / maxScrollTop) * (100 - sizePct) : 0;

  return { sizePct, offsetPct };
}

export interface OverlayScrollbarProps {
  children: ReactNode;
  /**
   * Classes for the scrollable viewport element — same placement as the bare
   * `overflow-y-auto` div this replaces (sticky/max-height/overflow are the
   * caller's call, e.g. watch-shell's `lg:sticky lg:top-20
   * lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto`).
   */
  className?: string;
  /** Overrides the viewport's default data-testid ("overlay-scrollbar-viewport"). */
  "data-testid"?: string;
}

interface DragState {
  startClientY: number;
  startScrollTop: number;
  /** px of content scroll per px of pointer movement, fixed for the gesture. */
  factor: number;
}

export function OverlayScrollbar({
  children,
  className,
  "data-testid": testId,
}: OverlayScrollbarProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [thumb, setThumb] = useState<ThumbMetrics | null>(null);

  const recompute = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    setThumb(
      computeThumbMetrics({
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        scrollTop: el.scrollTop,
      }),
    );
  }, []);

  // Initial measurement + re-measure on window resize.
  useEffect(() => {
    recompute();
    window.addEventListener("resize", recompute);
    return () => window.removeEventListener("resize", recompute);
  }, [recompute]);

  // Content-size changes with no scroll/resize event of their own (e.g. an
  // accordion inside the rail expanding/collapsing). Guarded: absent in
  // jsdom, so component tests drive recompute() via the scroll listener
  // instead — see the test file header comment.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => recompute());
    ro.observe(el);
    return () => ro.disconnect();
  }, [recompute]);

  function handleThumbPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const el = viewportRef.current;
    if (!el || !thumb) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);

    const trackPx = el.clientHeight;
    const thumbPx = (thumb.sizePct / 100) * trackPx;
    const draggablePx = trackPx - thumbPx;
    const scrollablePx = el.scrollHeight - el.clientHeight;

    dragRef.current = {
      startClientY: e.clientY,
      startScrollTop: el.scrollTop,
      factor: draggablePx > 0 ? scrollablePx / draggablePx : 0,
    };
  }

  function handleThumbPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const el = viewportRef.current;
    const drag = dragRef.current;
    if (!el || !drag) return;

    const deltaY = e.clientY - drag.startClientY;
    const maxScrollTop = el.scrollHeight - el.clientHeight;
    const next = Math.min(maxScrollTop, Math.max(0, drag.startScrollTop + deltaY * drag.factor));

    el.scrollTop = next;
    // The container's own `scroll` event may not fire synchronously (or at
    // all) against a test-mocked node, so recompute explicitly rather than
    // relying on it — real browsers get both, harmlessly (recompute is
    // idempotent for the same geometry).
    recompute();
  }

  function endDrag(e: ReactPointerEvent<HTMLDivElement>) {
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  }

  return (
    <div className="relative h-full">
      <div
        ref={viewportRef}
        data-testid={testId ?? "overlay-scrollbar-viewport"}
        onScroll={recompute}
        className={cn("[scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}
      >
        {children}
      </div>
      {thumb && (
        <div
          aria-hidden
          data-testid="overlay-scrollbar-track"
          className="pointer-events-none absolute inset-y-0 right-0 w-1.5 rounded-full bg-border/40"
        >
          <div
            data-testid="overlay-scrollbar-thumb"
            onPointerDown={handleThumbPointerDown}
            onPointerMove={handleThumbPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className={cn(
              "pointer-events-auto absolute right-0 w-1.5 cursor-grab touch-none rounded-full bg-muted-foreground/30",
              "transition-colors motion-reduce:transition-none",
              "hover:bg-muted-foreground/45 active:cursor-grabbing active:bg-muted-foreground/60",
            )}
            style={{ height: `${thumb.sizePct}%`, top: `${thumb.offsetPct}%` }}
          />
        </div>
      )}
    </div>
  );
}
