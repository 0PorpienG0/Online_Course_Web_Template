"use client";

// iOS install hint — the one piece iOS forces us to build by hand.
//
// On Android/desktop the browser surfaces its own install affordance. iOS Safari
// NEVER prompts and offers no programmatic install API, so an installable app is
// effectively invisible there unless we tell the user the manual gesture. This
// banner appears only when ALL of these hold:
//   • iOS (iPhone/iPad — iPadOS masquerades as "Mac" + touch, handled below)
//   • Safari (Chrome/Firefox on iOS can't Add to Home Screen as a PWA at all)
//   • not already running standalone (already installed → nothing to do)
//   • not previously dismissed (remembered in localStorage)
//
// Visibility is read via useSyncExternalStore: it returns false on the server
// (getServerSnapshot) so SSR renders nothing, then React reconciles to the real
// client value after hydration with no mismatch — the blessed way to read
// browser-only state without a setState-in-effect cascade.

import { useSyncExternalStore } from "react";
import { X } from "lucide-react";

import { cn } from "@/shared/utils/cn";

const DISMISS_KEY = "ios-install-hint-dismissed";

// External store plumbing. The snapshot is a deterministic boolean, so repeated
// getSnapshot() calls are reference-stable (no infinite loop). dismiss() flips
// localStorage and notifies subscribers to re-read.
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function getSnapshot(): boolean {
  const ua = window.navigator.userAgent;
  // iPadOS 13+ reports a desktop "Mac" UA, so also treat touch-capable Macs as iOS.
  const isIOS =
    /iphone|ipad|ipod/i.test(ua) ||
    (ua.includes("Mac") && "ontouchend" in document);
  if (!isIOS) return false;

  // Exclude in-app/other browsers — only real Safari can Add to Home Screen on
  // iOS. Chrome/Firefox/Edge carry crios/fxios/edgios; common in-app webviews
  // (Facebook, Instagram, WeChat, Line) carry their own tokens and can't install.
  const isSafari =
    /safari/i.test(ua) &&
    !/crios|fxios|edgios|android|fban|fbav|fbios|instagram|micromessenger|\bline\b/i.test(
      ua,
    );
  if (!isSafari) return false;

  // Already installed?
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    nav.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches;
  if (isStandalone) return false;

  try {
    return window.localStorage.getItem(DISMISS_KEY) !== "1";
  } catch {
    return true; // localStorage blocked (private mode) — still worth showing once.
  }
}

function getServerSnapshot(): boolean {
  return false;
}

function dismiss() {
  try {
    window.localStorage.setItem(DISMISS_KEY, "1");
  } catch {
    // ignore — worst case it reappears next session.
  }
  listeners.forEach((l) => l());
}

export function IosInstallHint() {
  const visible = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  if (!visible) return null;

  return (
    <div
      role="status"
      className={cn(
        "fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md items-center gap-3",
        "rounded-xl border border-border bg-card/95 px-4 py-3 shadow-lg backdrop-blur",
        "supports-[backdrop-filter]:bg-card/80",
      )}
    >
      {/* iOS share glyph (square base + up arrow) — drawn inline so it always
          matches the real Share button regardless of icon-set naming. */}
      <ShareGlyph className="size-5 shrink-0 text-foreground" />
      <p className="flex-1 text-sm leading-snug text-foreground">
        Install this app: tap <span className="font-medium">Share</span> then{" "}
        <span className="font-medium">Add to Home Screen</span>.
      </p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss install hint"
        className="-mr-1 shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

function ShareGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 15V3" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}
