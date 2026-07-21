import { brand } from "@/shared/brand";
import { BrandPanel } from "@/features/auth/brand-panel";

// The shared shell for every screen on the auth surface — today /login and
// /must-change-password. Not a login-only component: the forced
// password-change route inherits login's treatment by design (auth redesign
// Q5), so both pages compose their content inside this one shell.
//
// Server-safe: no "use client", no hooks, no state — matches BrandPanel and
// keeps the shell off the client bundle. All interactivity lives in the
// children (AuthForm / ChangePasswordForm).
//
// Originally built as a cinematic warm-dark split (dark BrandPanel + light
// content column as two flatly-colored siblings). The user reviewed that
// live and rejected it: too dark, the glow read as "black", the seam between
// the two sides was too obvious, the card felt small. Relit per the auth
// relight's locked decisions — same split concept, same glow ambition, but
// on light tokens throughout and with the color-block seam removed:
//
//   - The root itself now carries `bg-background` (not left to `body`'s
//     default) so the invariant is explicit and testable here, not implied
//     by something outside this component. BrandPanel no longer paints its
//     own background (see brand-panel.tsx) — both the desktop panel and
//     `main` show the exact same fill, so the split reads through
//     layout/whitespace/the glow only, never a competing color block.
//   - The mobile header strip is relit alongside the desktop panel (both
//     halves of the surface move together, per decision 5) — light tokens,
//     with a hairline `border-b` standing in for the (absent-on-mobile)
//     panel as the only structural separation from the form below.
//
// Desktop (lg+): a full-height split. BrandPanel sits on the left, the
// content column on the right, both filling the viewport. Asymmetric on
// purpose — BrandPanel only needs room for a wordmark and a few lines of
// tagline, so it takes the minority share (42%) and the content column,
// which carries the actual sign-in/change-password card, gets the majority
// (58%). A percentage width (not a fixed px column) keeps both sides fluid
// together as the viewport resizes between 1280-1600px.
//
// Mobile (below lg, Capacitor ~390px): NOT a stacked 50/50 split — the full
// BrandPanel would spend half of the smallest viewport the product ships to
// on brand voice. Instead a slim header strip carries just the wordmark
// (identical treatment to the panel's, so the two read as one system) and
// the content fills the page below it.
//
// Motion: the sanctioned entrance idiom (dashboard-hero.tsx's `ENTRANCE`)
// applies ONLY to the content wrapper. BrandPanel and its glow are STATIC —
// brand-panel.tsx's own contract forbids animating the wordmark/tagline/
// motif — and the slim mobile header mirrors that stillness for the same
// "recede, don't announce" reason DESIGN.md gives the watermark.
//
// The round-2/round-3 auth panel review board (query-param-driven `panel`
// composition switch, including the dark-glass "swing" panels) was rejected
// wholesale by the user and deleted.
const ENTRANCE =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300";

interface AuthShellProps {
  children: React.ReactNode;
  motif?: "rings" | "rail";
}

export function AuthShell({ children, motif }: AuthShellProps) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-background lg:flex-row">
      {/* Desktop-only panel. Hidden entirely (not just visually) below lg
          so its markup never fights the mobile header for space. No
          background of its own — see the file header + brand-panel.tsx: it
          shares the bg-background declared on this root, so there is no
          color-block seam against `main`. */}
      <div className="hidden lg:block lg:w-[42%]">
        <BrandPanel motif={motif} />
      </div>

      {/* Mobile-only slim branded header strip. Mirrors BrandPanel's
          wordmark classes exactly so the two read as one system. Relit
          alongside the desktop panel — light tokens, with a hairline
          bottom border as the only structural separation from the form
          below (there is no panel/glow on mobile to imply the split). */}
      <div className="flex min-h-14 items-center border-b border-border px-6 sm:min-h-16 sm:px-10 lg:hidden">
        <span className="font-display text-sm font-semibold tracking-[0.2em] text-foreground uppercase">
          {brand.name}
        </span>
      </div>

      <main className="flex flex-1 items-center justify-center bg-background p-6 sm:p-10 lg:p-16">
        <div className={ENTRANCE}>{children}</div>
      </main>
    </div>
  );
}
