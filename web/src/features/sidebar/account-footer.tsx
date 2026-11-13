"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Popover } from "@base-ui/react/popover";
import { LogOut } from "lucide-react";

import { signOut } from "@/features/auth/client";
import { Button } from "@/shared/ui/button";
import { BottomSheet } from "@/shared/ui/bottom-sheet";
import { cn } from "@/shared/utils/cn";
import type { SidebarViewer } from "./viewer";
import type { FooterSurface } from "./shell";

// ─────────────────────────────────────────────────────────────────────────────
// AccountFooter — the shipping design.
//
// A hybrid, not a fourth variant: direction C's account CARD (identity first,
// one action, laid out like a dialog rather than a menu) sized to B's
// instinct — the card is not the rail, it is the rail's CONTENT COLUMN.
//
// THE WIDTH: 240px (`w-60`), fixed, in every rail state. This is the rail's
// inner column — `w-64` (256) minus the footer strip's own `px-2` (8) on each
// side. Expanded, the card lands flush with the nav rows and the trigger
// above it, reading as "part of the sidebar" because it shares that column.
// Collapsed, the SAME 240px card floats out from the 64px spine — the
// collapsed rail loses nothing, which is C's whole thesis; identity is not a
// function of rail width. `w-64` here would be a different bug wearing the
// same symptom: C's original card WAS `w-64`, anchored to a trigger already
// inset 8px by the footer strip's own padding, so a rail-width card hung 8px
// onto the page. Sized-to-rail-but-anchored-to-something-inset-from-it was
// the bug; a conditional width keyed to the rail's collapse state would be a
// second, worse one, because it would make the collapsed card ~48px and
// destroy the reason C won. One fixed width, no conditional — and no
// container query reaches this box to do it responsively even if one wanted
// to: `Popover.Popup` lives in a `Popover.Portal`, outside the `@container`
// element's own DOM subtree.
//
// THE ROLE CHIP IS CUT. Role is stated once, in the rail's own header — a
// second badge here would be the same fact living in two places on screen at
// once. `initialOf` is the only thing kept from the variants' role-badge.tsx;
// that file dies with them.
//
// ONE-PRESS SIGN-OUT. No arming, no confirm step: the button under the
// divider does the whole thing on a single click.
//
// SURFACE, NOT COLLAPSED. `surface` selects the presentation the rail's two
// mounted instances need — an anchored popover for the desktop rail, a bottom
// sheet for the mobile drawer — and is legitimate exactly because the rail
// already renders this component twice, in two CSS-gated subtrees, so the
// parent already knows which context each instance is in without a client
// media query. `collapsed` never crosses this seam: the footer has no
// business knowing the rail's width, only which chrome it sits inside.
// Required, deliberately — see the note on the prop itself below.
// ─────────────────────────────────────────────────────────────────────────────

function initialOf({ name, email }: { name: string; email: string }): string {
  return (name || email).trim().charAt(0).toUpperCase();
}

// min-h-11, not h-11 — MEASURED (see shell.tsx): the row holds a Thai name and
// must grow for stacked tone marks while never dropping under the 44px floor.
const TRIGGER_CLASS = cn(
  "flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left transition-colors outline-none",
  "hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring",
  "aria-expanded:bg-muted",
  "@max-[9rem]/footer:justify-center @max-[9rem]/footer:px-0",
  "@max-[9rem]/footer:mx-auto @max-[9rem]/footer:w-11",
);

function TriggerAvatar({ viewer }: { viewer: SidebarViewer }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-xs leading-none font-semibold text-foreground"
    >
      {initialOf(viewer)}
    </span>
  );
}

function TriggerName({ name }: { name: string }) {
  // leading-normal, not leading-tight — measured: a Thai name in the display
  // face at 14px/600 inks 18px and leading-tight is a 17.5px box.
  return (
    <span className="min-w-0 flex-1 truncate font-display text-sm leading-normal font-semibold tracking-tight text-foreground @max-[9rem]/footer:hidden">
      {name}
    </span>
  );
}

// `surface` is REQUIRED, deliberately: there is no safe default. Defaulting to
// "rail" hands a caller who forgets it the popover card — and a popover card
// inside the mobile drawer is exactly the anchoring bug the fixed 240px width
// exists to kill. The rail renders this twice and always knows which it is, so
// a default would only ever paper over a mistake.
export function AccountFooter({
  viewer,
  surface,
}: {
  viewer: SidebarViewer;
  surface: FooterSurface;
}) {
  const router = useRouter();
  const { name, email } = viewer;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const nameId = useId();

  async function handleSignOut() {
    await signOut();
    // Re-render signed-out. On a gated page this re-runs the server session
    // guard, which bounces to login.
    router.refresh();
  }

  if (surface === "drawer") {
    return (
      <div data-slot="account-footer" data-variant="drawer" className="@container/footer">
        <button
          type="button"
          aria-label="เมนูบัญชี"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
          className={TRIGGER_CLASS}
        >
          <TriggerAvatar viewer={viewer} />
          <TriggerName name={name} />
        </button>

        {/* pushHistoryOnOpen (8a): this sheet opens INSIDE a drawer that
            already pushes its own history entry. Without one of its own, a
            single Back would pop the drawer's entry — closing the drawer and
            orphaning the sheet above nothing. Its own entry makes Back unwind
            LIFO: sheet first, drawer second. */}
        <BottomSheet
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          pushHistoryOnOpen
          labelledBy={nameId}
          className="p-3"
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted text-sm leading-none font-semibold text-foreground"
            >
              {initialOf(viewer)}
            </span>
            <div className="min-w-0 flex-1">
              <p
                id={nameId}
                className="truncate font-display text-sm leading-normal font-semibold tracking-tight text-foreground"
              >
                {name}
              </p>
              <p className="truncate text-xs leading-normal text-muted-foreground">{email}</p>
            </div>
          </div>

          <div className="-mx-3 my-3 h-px bg-border" />

          <Button variant="outline" size="lg" onClick={handleSignOut} className="w-full">
            <LogOut className="size-4" aria-hidden="true" />
            ออกจากระบบ
          </Button>
        </BottomSheet>
      </div>
    );
  }

  return (
    <Popover.Root>
      <div data-slot="account-footer" data-variant="rail" className="w-full min-w-0 @container/footer">
        <Popover.Trigger aria-label="เมนูบัญชี" className={TRIGGER_CLASS}>
          <TriggerAvatar viewer={viewer} />
          <TriggerName name={name} />
        </Popover.Trigger>
      </div>

      <Popover.Portal>
        <Popover.Positioner
          data-slot="account-card-positioner"
          side="top"
          align="start"
          sideOffset={8}
          // z-index sits on the POSITIONER as well as the popup: the
          // positioner is `position: fixed`, which creates its own stacking
          // context, so a z-index that lived only on the popup inside it would
          // be scoped there and never actually clear the mobile drawer.
          className="z-[60]"
        >
          <Popover.Popup
            className={cn(
              // w-60 (240px), fixed — see the header comment. Never
              // w-64: that is the full rail, not this card's column.
              "z-[60] w-60 rounded-lg border border-border bg-background p-3 shadow-md outline-none",
              "origin-bottom transition-[opacity,transform] duration-[180ms] ease-out",
              "data-[starting-style]:translate-y-1 data-[starting-style]:opacity-0",
              "data-[ending-style]:translate-y-1 data-[ending-style]:opacity-0",
              "motion-reduce:transition-none",
            )}
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted text-sm leading-none font-semibold text-foreground"
              >
                {initialOf(viewer)}
              </span>
              <div className="min-w-0 flex-1">
                <Popover.Title className="truncate font-display text-sm leading-normal font-semibold tracking-tight text-foreground">
                  {name}
                </Popover.Title>
                <Popover.Description className="truncate text-xs leading-normal text-muted-foreground">
                  {email}
                </Popover.Description>
              </div>
            </div>

            <div className="-mx-3 my-3 h-px bg-border" />

            <Button variant="outline" size="lg" onClick={handleSignOut} className="w-full">
              <LogOut className="size-4" aria-hidden="true" />
              ออกจากระบบ
            </Button>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
