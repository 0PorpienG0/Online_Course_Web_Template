<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Gotcha: adding a NEW custom property to `globals.css` needs a dev restart

The dev cache can desync the two halves of a token: it re-scans your components
and emits the new utility (e.g. `.hover\:bg-primary-hover`), while still serving
a **cached `:root` that lacks the variable the utility references**. CSS treats
an undefined `var()` as invalid-at-computed-value-time, so the property silently
falls back to its initial value — a `background-color` becomes *transparent*, and
an element can vanish rather than error.

Symptoms: a change that is provably correct in the source, passes `vitest` and
`tsc`, and works in `next build`, but is broken in `npm run dev`. Changing an
*existing* property's value hot-reloads fine; only *new* properties desync.

Fix: `rm -rf .next/dev .next/cache` and restart the dev server.

Because of this, "the CSS rule compiled" is not evidence the UI renders — verify
that the declaration **and** its consumer are present in the stylesheet the
server actually serves, not just in the source or the production bundle.
