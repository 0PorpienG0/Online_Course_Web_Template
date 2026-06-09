// LE-4 — placeholder watermarked player for the gated /watch route. A deliberate
// copy of marketing's static HeroPlayerMock (the marketing file stays untouched),
// but fed the real session identity instead of hardcoded text so the demo shows
// *your* name drifting on the frame. This whole component is thrown away when the
// real Bunny player + Lane D watermark land at the same route — it proves the
// site + flow today, not the watermark tech.
export interface PlayerMockProps {
  name: string;
  email: string;
  maskedId: string;
  lessonTitle: string;
}

export function PlayerMock({
  name,
  email,
  maskedId,
  lessonTitle,
}: PlayerMockProps) {
  return (
    <div className="w-full">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-gradient-to-br from-muted to-background shadow-sm">
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="inline-flex size-16 items-center justify-center rounded-full bg-background/80 text-foreground shadow-sm">
            <span aria-hidden className="ml-1 text-2xl">
              ▶
            </span>
          </span>
        </div>

        {/* Identity watermark — the product, made visible. Static here; the real
            overlay (Lane D) is session-seeded and drifts. */}
        <div
          data-testid="watermark"
          className="absolute right-3 top-3 rounded-md bg-background/70 px-2 py-1 text-right text-[0.7rem] leading-tight text-muted-foreground backdrop-blur"
        >
          {name} · {email}
          <br />
          {maskedId}
        </div>
        <div className="absolute bottom-12 left-4 rotate-[-4deg] rounded-md bg-background/40 px-2 py-1 text-[0.65rem] text-muted-foreground/80 backdrop-blur">
          {email}
        </div>

        <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-background/70 to-transparent" />
        <div className="absolute inset-x-3 bottom-2 flex items-center gap-2">
          <div className="h-1 flex-1 rounded-full bg-foreground/15">
            <div className="h-full w-1/4 rounded-full bg-primary" />
          </div>
          <span className="text-[0.6rem] text-muted-foreground">1.0×</span>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        Now playing: <span className="text-foreground">{lessonTitle}</span>
      </p>
    </div>
  );
}

// Masked sample ID for the watermark (CONTEXT §10 — the demo uses a masked sample
// ID, not a real citizen ID). Derived from the email so it is stable per viewer.
export function maskedSampleId(email: string): string {
  let n = 0;
  for (let i = 0; i < email.length; i++) {
    n = (n * 31 + email.charCodeAt(i)) % 10000;
  }
  return `ID ••• ••• ${n.toString().padStart(4, "0")}`;
}
