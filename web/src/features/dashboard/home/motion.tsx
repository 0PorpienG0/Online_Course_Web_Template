"use client";

import { useEffect, useRef, useState } from "react";

// Client-side motion helpers for the home dashboard. Both are progressive:
// the server renders the final state (real numbers, visible cards), and
// motion is layered on after hydration — never under prefers-reduced-motion.

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * A block whose `.reveal-item` children rise in (staggered by their `--d`)
 * the first time the block scrolls into view vertically. A block already on
 * screen at load plays at once. Horizontal scrolling inside it never
 * re-triggers anything: the observer watches the block, not the cards.
 */
export function RevealGroup({
  as: Tag = "div",
  className,
  children,
}: {
  as?: "div" | "section";
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [state, setState] = useState<"idle" | "armed" | "in">("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    const rect = el.getBoundingClientRect();
    const onScreen = rect.top < window.innerHeight && rect.bottom > 0;
    // Layout is only knowable after mount.
    setState(onScreen ? "in" : "armed");
    if (onScreen) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setState("in");
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as React.Ref<HTMLDivElement>}
      data-reveal={state === "idle" ? undefined : state}
      className={className}
    >
      {children}
    </Tag>
  );
}

/**
 * A number that counts up from 0 (ease-out, 1s) the first time it is seen.
 * Server-rendered as the final value, so it is always right without JS.
 */
export function CountUp({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const format = (n: number) => n.toFixed(decimals);

  useEffect(() => {
    const el = ref.current;
    if (!el || value <= 0 || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    let frame = 0;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - start) / 1000);
        el.textContent = format(value * (1 - Math.pow(1 - k, 3)));
        if (k < 1) frame = requestAnimationFrame(tick);
      };
      el.textContent = format(0);
      frame = requestAnimationFrame(tick);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      el.textContent = format(value);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- format is derived from decimals
  }, [value, decimals]);

  return <span ref={ref}>{format(value)}</span>;
}
