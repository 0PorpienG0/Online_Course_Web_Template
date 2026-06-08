// FAQ section. Uses the native <details>/<summary> disclosure so it works without
// client JS — keeps the marketing route a pure server component.

type QA = {
  q: string;
  a: string;
};

const faqs: QA[] = [
  {
    q: "Does the watermark stop screen recording?",
    a: "Nothing stops a camera pointed at a screen, and we don’t pretend otherwise. What we do is make every recording traceable: the viewer’s identity is stamped across the frame, so a leak points straight back to the account that made it.",
  },
  {
    q: "Can students still share one login?",
    a: "Not for long. Each account allows one active session — a second sign-in ends the first within seconds, so two people can’t watch on one login at the same time.",
  },
  {
    q: "Will the protection get in the students’ way?",
    a: "No. They get a normal modern player: it resumes where they stopped and lets them change speed. The watermark and session checks run in the background.",
  },
  {
    q: "Can I limit how long someone has access?",
    a: "Yes. Access can be lifetime or time-boxed, and you can cap total watch time per enrollment — useful for trials and tiered offers.",
  },
];

export function Faq() {
  return (
    <section className="border-t border-border/60">
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 lg:py-20">
        <h2 className="mb-8 text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          Questions, answered
        </h2>
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {faqs.map((item) => (
            <details key={item.q} className="group px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
                {item.q}
                <span
                  aria-hidden
                  className="text-muted-foreground transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm text-muted-foreground text-pretty">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
