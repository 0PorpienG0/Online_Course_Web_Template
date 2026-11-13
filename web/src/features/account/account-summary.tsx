import { Badge } from "@/shared/ui/badge";

import type { AccountLeaseView, AccountView } from "./account-core";

// AccountSummary — /account's one composite: identity (name, email), role,
// member-since, and playback-lease status. Read-only, zero actions; the
// change-password link + sign-out button are locked and live outside this
// component, on the page.
//
// The bet: IDENTITY LEADS. /account is absent from DESIGN.md's Screen
// Hierarchy table, so no primary element was defined for it — the variant
// board (kit/account, now retired) put that question to a human as three
// directions: identity leads / the record leads / the lease leads. Identity
// won. An initial avatar + the name at heading scale answer "whose account is
// this" in one glance; role, member-since and lease status are supporting
// facts and recede to a quiet meta row below a hairline rule.
//
// What that rules out, deliberately: the lease is NOT the subject here. It is
// one of three equal facts in the meta row, reported through a small chip —
// never a status console. Per DESIGN.md Security Tone this page reads as a
// calm private studio, not surveillance.

/**
 * Email carries identity when `name` is blank. Never render an empty name —
 * the identity slot must always fall back to something that identifies the
 * account.
 */
function identityName(view: AccountView): string {
  const trimmed = view.name.trim();
  return trimmed.length > 0 ? trimmed : view.email;
}

/**
 * Dates render server-side, where the runtime's default locale is whatever
 * the host happens to be configured with (usually en-US) — an implicit
 * `toLocaleDateString()` would silently change format when the deploy target
 * changes. Pinned so every viewer sees the same thing. en-GB, not th-TH:
 * th-TH renders the Buddhist era (2568 for 2025), which is a product decision
 * nobody has taken. Revisit if/when this app grows a real i18n layer.
 */
const DATE_LOCALE = "en-GB";

/** All user-facing dates: body sans + tabular-nums, never mono (DESIGN.md). */
function formatDate(date: Date): string {
  return date.toLocaleDateString(DATE_LOCALE);
}

function formatDateTime(date: Date): string {
  return date.toLocaleString(DATE_LOCALE);
}

// Lease copy — reported, never policed (DESIGN.md Security Tone). No device,
// location, or "another session" implication anywhere: `PlaybackLease` has no
// device field, so none of these strings may claim to know one.
const LEASE_HEADLINE: Record<AccountLeaseView["status"], string> = {
  active: "ใช้งานอยู่ในขณะนี้",
  idle: "ไม่มีการใช้งานในขณะนี้",
  none: "ยังไม่มีการเข้าใช้งาน",
};

// Every lease status wears the neutral chip. Ember stays off the lease
// entirely: it is rare-and-meaningful (CTA / active / progress / focus only),
// and a lease chip is none of those — so `accent` is banned here. `neutral`
// is the only intent used here, not Badge's only legal value (see
// shared/ui/badge.tsx's BadgeIntent union — warning/error exist too, reserved
// for other surfaces like the admin dashboard's needs-attention lane).
// The headline text carries the status distinction; the chip just frames it.
// If the rendered page proves a tone channel is genuinely needed, that is the
// Badge lock's anticipated "day something actually needs one" — a user call.

function LastSeenLine({ lease }: { lease: AccountLeaseView }) {
  if (!lease.lastSeenAt) return null;
  return (
    <p className="text-muted-foreground">
      ใช้งานล่าสุดเมื่อ <span className="tabular-nums">{formatDateTime(lease.lastSeenAt)}</span>
    </p>
  );
}

export function AccountSummary({ view }: { view: AccountView }) {
  const { lease } = view;
  const name = identityName(view);
  const initial = name.charAt(0).toUpperCase();

  return (
    <div data-slot="account-summary" className="rounded-xl border border-border bg-background p-6">
      <div className="flex flex-wrap items-start gap-4">
        <div
          aria-hidden
          className="flex size-16 shrink-0 items-center justify-center rounded-full bg-secondary text-2xl font-medium text-muted-foreground"
        >
          {initial}
        </div>
        <div className="min-w-0 space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight break-words">{name}</h2>
          <p className="text-muted-foreground break-words">{view.email}</p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-start gap-x-8 gap-y-4 border-t border-border pt-5 text-sm">
        <div className="space-y-1">
          <p className="text-muted-foreground">บทบาท</p>
          <p className="font-medium">{view.roleLabel}</p>
        </div>
        <div className="space-y-1">
          <p className="text-muted-foreground">เป็นสมาชิกตั้งแต่</p>
          <p className="font-medium tabular-nums">{formatDate(view.memberSince)}</p>
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-muted-foreground">สถานะการใช้งาน</p>
          <Badge>{LEASE_HEADLINE[lease.status]}</Badge>
          <LastSeenLine lease={lease} />
        </div>
      </div>
    </div>
  );
}
