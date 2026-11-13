import { cn } from "@/shared/utils/cn";

// Badge — a small pill of standing text: a status, a role, a state.
//
// KEYED TO VISUAL INTENT, NEVER DOMAIN STATE (the kit-board rule). The badge
// takes an `intent` and nothing else; it does not know what a "draft" or a
// "teacher" is, and it must never learn. A `status`/`role` prop would mean
// every new domain concept comes back to edit the one file that should be the
// most reusable in the tree, and the domain mapping would end up living
// furthest from the domain. Callers own the mapping; the badge owns the look.
//
// `neutral` is the 90% case and recedes; `accent` marks the exception.
// DESIGN.md spends ember on four things — primary CTA, active nav, progress,
// focus — so a badge that wears ember by default would be the fifth, and "one
// accent, used rarely" is how the system stays legible.
//
// `warning`/`error` were withheld at the kit-board lock ("a real option the
// day something actually needs one" — see account-summary.tsx's lease chip,
// which stayed neutral pending exactly this). The admin dashboard's
// needs-attention lane is that day: five kinds genuinely split into "broken"
// (video_errored) vs. "an expected limit, not a failure" (near_cap,
// near_expiry) per Security Tone, and a single neutral chip can't carry that
// distinction — the row's Thai kind label would be doing all the work twice
// (once in text, once failing to show in the swatch). Same tint convention as
// `text-destructive`/`bg-destructive/10` already used app-wide (e.g.
// features/player/lesson-switch-alert.tsx) — no new color vocabulary.
export type BadgeIntent = "neutral" | "accent" | "warning" | "error";

const INTENT_CLASS: Record<BadgeIntent, string> = {
  neutral: "bg-muted text-muted-foreground",
  accent: "bg-brand-soft text-brand-ink",
  warning: "bg-warning/10 text-warning",
  error: "bg-destructive/10 text-destructive",
};

export function Badge({
  intent = "neutral",
  className,
  children,
}: {
  intent?: BadgeIntent;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      data-slot="badge"
      data-intent={intent}
      className={cn(
        // leading-normal, never leading-none — MEASURED (headless Chromium,
        // canvas TextMetrics, against the real webfonts), not assumed. At
        // 12px/500 in the real sans stack:
        //   "ผู้ดูแลระบบ"      ink 14px  (ผู้ stacks a vowel below, tone above)
        //   "เมนูบัญชี"        ink 14px  (ญ's tail + ู)
        //   "ada@example.com"  ink 11px  (Latin)
        // leading-none is a 12px box, so Thai clips by 2px while the identical
        // Latin badge fits — which is exactly how this ships unnoticed in a
        // Thai-first app. leading-normal (18px) + py-0.5 clears 14px with room.
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs leading-normal font-medium whitespace-nowrap",
        INTENT_CLASS[intent],
        className,
      )}
    >
      {children}
    </span>
  );
}
