// The three Phase 1 differentiators (per build spec E1): traceable watermark,
// single-device sessions, resume + speed. Plain server component — static content.

type Feature = {
  title: string;
  body: string;
  icon: string;
};

const features: Feature[] = [
  {
    icon: "🔏",
    title: "Traceable watermark",
    body: "Every frame carries the viewer’s name, email, and masked ID. It moves, it can’t be cropped out, and it ties any recording back to a single account.",
  },
  {
    icon: "📱",
    title: "One device at a time",
    body: "A new sign-in ends the previous session within seconds. Shared logins stop working the moment two people try to watch at once.",
  },
  {
    icon: "⏯️",
    title: "Resume & speed control",
    body: "Students pick up exactly where they left off and adjust playback speed — the watch experience stays smooth while protection runs underneath.",
  },
];

export function FeatureGrid() {
  return (
    <section id="features" className="scroll-mt-16 border-t border-border/60">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
        <div className="mx-auto mb-12 max-w-2xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Protection your students never have to think about
          </h2>
          <p className="mt-3 text-muted-foreground text-pretty">
            The hard part runs invisibly. What learners see is a fast, modern player —
            what you get is content that stays where you sold it.
          </p>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div
              key={f.title}
              className="flex flex-col gap-3 rounded-xl border border-border bg-card p-6 text-card-foreground transition-colors hover:border-foreground/20"
            >
              <span
                aria-hidden
                className="inline-flex size-10 items-center justify-center rounded-lg bg-muted text-lg"
              >
                {f.icon}
              </span>
              <h3 className="text-base font-semibold">{f.title}</h3>
              <p className="text-sm text-muted-foreground text-pretty">{f.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
