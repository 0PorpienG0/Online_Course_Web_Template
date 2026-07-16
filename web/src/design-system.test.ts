import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// This suite protects two design-system invariants by reading source files
// off disk as TEXT and asserting on their contents. Neither invariant can be
// checked by rendering a component or by an ESLint AST rule:
//
//   - Rule 1 lives in CSS custom-property declarations, not JS/TS syntax, so
//     ESLint (which never parses .css) is structurally blind to it.
//   - Rule 2's one real violation in this repo lives inside a plain string
//     constant (`Record<string, string>`), not a JSX `className` attribute,
//     so a className-focused AST rule would sail right past it. Grepping the
//     raw file text catches it regardless of where the string appears.
//
// Neither test imports or renders anything from src/ — this is pure
// file-text scanning with node:fs.

const SRC_DIR = fileURLToPath(new URL("./", import.meta.url));
const GLOBALS_CSS_PATH = fileURLToPath(new URL("./app/globals.css", import.meta.url));

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ── Rule 1 — every ember-family token's oklch literal is declared exactly once ──

const EMBER_TOKENS = ["--ember", "--ember-hover", "--ember-soft", "--ember-ink", "--on-ember"];

describe("design system — ember tokens declared exactly once (globals.css)", () => {
  const cssText = readFileSync(GLOBALS_CSS_PATH, "utf-8");

  // Isolate the :root block body. globals.css has no nested braces inside
  // :root, so a non-greedy match up to the first closing brace is exact.
  const rootBlockMatch = cssText.match(/:root\s*\{([^}]*)\}/);
  if (!rootBlockMatch) {
    throw new Error("Could not find a :root block in globals.css — has the file structure changed?");
  }
  const rootBlock = rootBlockMatch[1];

  it.each(EMBER_TOKENS)("%s's literal value appears exactly once in the whole file", (token) => {
    // Anchor on the exact token name followed immediately by ':' at the
    // start of a declaration line, so e.g. "--ember:" cannot also match
    // "--ember-hover:" / "--ember-soft:" / "--ember-ink:" (all share the
    // "--ember" prefix as substrings).
    const declRegex = new RegExp(`^\\s*${escapeRegExp(token)}:\\s*([^;]+);`, "m");
    const declMatch = rootBlock.match(declRegex);

    expect(
      declMatch,
      `Could not find a "${token}:" declaration inside the :root block of globals.css.`,
    ).not.toBeNull();

    const value = declMatch![1].trim();

    // Count every occurrence of the literal value string across the ENTIRE
    // file (not just :root) — a stray copy in .dark or elsewhere must still
    // be caught. Plain substring counting avoids re-escaping bugs from
    // building another regex out of an oklch() value.
    const count = cssText.split(value).length - 1;

    expect(
      count,
      `Expected ${token}'s value ${value} to appear exactly once in globals.css (declared once, referenced everywhere else via var(${token})), but found it ${count} time(s). Replace the extra literal copies with var(${token}).`,
    ).toBe(1);
  });
});

// ── Rule 2 — no numbered Tailwind palette classes outside the player ──

const UTILITY_PREFIXES = [
  "bg",
  "text",
  "border",
  "ring",
  "outline",
  "fill",
  "stroke",
  "from",
  "to",
  "via",
  "divide",
  "placeholder",
  "accent",
  "caret",
  "decoration",
  "shadow",
];

const COLOR_FAMILIES = [
  "slate",
  "gray",
  "zinc",
  "neutral",
  "stone",
  "red",
  "orange",
  "amber",
  "yellow",
  "lime",
  "green",
  "emerald",
  "teal",
  "cyan",
  "sky",
  "blue",
  "indigo",
  "violet",
  "purple",
  "fuchsia",
  "pink",
  "rose",
];

const SHADES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"];

const NUMBERED_PALETTE_REGEX = new RegExp(
  `\\b(?:${UTILITY_PREFIXES.join("|")})-(?:${COLOR_FAMILIES.join("|")})-(?:${SHADES.join("|")})(?:\\/\\d+(?:\\.\\d+)?)?(?!\\w)`,
  "g",
);

function collectFiles(dir: string, extensions: string[]): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath, extensions));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results;
}

function toPosixRelative(filePath: string): string {
  return path.relative(SRC_DIR, filePath).split(path.sep).join("/");
}

function collectSourceFiles(): string[] {
  return collectFiles(SRC_DIR, [".ts", ".tsx"]).filter((filePath) => {
    const relPath = toPosixRelative(filePath);
    if (relPath.startsWith("features/player/")) return false;
    if (/\.(test|spec)\.tsx?$/.test(relPath)) return false;
    return true;
  });
}

describe("design system — no numbered Tailwind palette classes outside the player", () => {
  it("contains no bg-*/text-*/border-*/etc numbered color utilities in src/ (excluding features/player and test files)", () => {
    const targetFiles = collectSourceFiles();

    const violations: string[] = [];

    for (const filePath of targetFiles) {
      const text = readFileSync(filePath, "utf-8");
      const matches = text.match(NUMBERED_PALETTE_REGEX);
      if (matches) {
        const relPath = toPosixRelative(filePath);
        for (const match of matches) {
          violations.push(`${relPath}: "${match}"`);
        }
      }
    }

    expect(
      violations,
      `Found ${violations.length} numbered Tailwind palette class(es) outside the design system's scope. Use a design-system token (e.g. var(--ember), bg-primary, text-muted-foreground) instead of a raw numbered palette utility:\n${violations.join("\n")}`,
    ).toEqual([]);
  });
});

// ── Rule 3 — the retired 3px translucent focus ring never comes back ──
//
// The focus ring is a system-wide rule that lives as a copy-pasted string in
// ~9 files, not as one component: button, input, the sidebar nav + avatar, and
// five admin forms that each re-type the input's classes. Nothing structurally
// stops a new file from copying the retired pattern back in — and one already
// did drift (the kit board's nav-item specimen kept the old ring after the real
// sidebar moved), which is what motivated this guard. A text scan is the right
// tool for the same reason as Rule 2: the pattern is a string, and it can sit
// in a `cva` base, a plain constant, or a JSX className.

// Both halves of the retired pattern are banned. The ring changed on two axes at
// once — 3px → 1px and half-opacity → full-strength — so a partial revert that
// re-copies only the width (`focus-visible:ring-3 focus-visible:ring-ring`) is at
// least as likely as one that re-copies the opacity, and is the one a text scan
// for "/50" alone would wave through. `focus-visible:` prefix-scoping is load-
// bearing: bare `ring-3` would false-positive on the `aria-invalid:ring-3` error
// ring, which is a persistent indicator rather than focus and is deliberately
// still the chunky treatment.
const RETIRED_FOCUS_RINGS = ["focus-visible:ring-ring/50", "focus-visible:ring-3"];

// Comments are stripped before scanning: the whole point of a retired pattern is
// that docs explain what it was and why it went away, and those explanations
// have to be free to quote the literal string. Only live code counts.
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

describe("design system — the retired translucent focus ring stays retired", () => {
  it.each(RETIRED_FOCUS_RINGS)(
    "contains no %s in src/ (the ring is 1px full-strength ember)",
    (retired) => {
      const violations = collectSourceFiles()
        .filter((filePath) => stripComments(readFileSync(filePath, "utf-8")).includes(retired))
        .map(toPosixRelative);

      expect(
        violations,
        `Found the retired focus ring "${retired}" in ${violations.length} file(s). DESIGN.md specifies a 1px full-strength ring: use "focus-visible:ring-1 focus-visible:ring-ring". A 3px half-opacity ember over the warm page composites to a muddy wash rather than a deliberate line:\n${violations.join("\n")}`,
      ).toEqual([]);
    },
  );
});

// ── Rule 4 — the primary button's hover never goes back to an opacity fade ──
//
// DESIGN.md states this as a hard rule ("Never write `hover:bg-primary/<n>`"),
// and it is the one rule in the system with a proven failure behind it: on a
// light page `bg-primary/80` composites toward the *page*, so the button got
// paler on hover instead of darker. The fix was a new consumption token,
// `--primary-hover` → `ember-hover`. Stock shadcn ships no hover name, so every
// future paste from shadcn docs or an LLM will reach for `bg-primary/<n>` again —
// this is exactly the "nothing structurally stops it" shape that motivated Rule 3.

const RETIRED_PRIMARY_HOVER = /hover:bg-primary\/\d/;

describe("design system — the primary hover darkens, never fades", () => {
  it("contains no hover:bg-primary/<n> in src/ (use hover:bg-primary-hover)", () => {
    const violations = collectSourceFiles()
      .filter((filePath) => RETIRED_PRIMARY_HOVER.test(stripComments(readFileSync(filePath, "utf-8"))))
      .map(toPosixRelative);

    expect(
      violations,
      `Found "hover:bg-primary/<n>" in ${violations.length} file(s). DESIGN.md: use "hover:bg-primary-hover", which resolves to ember-hover and genuinely darkens. An opacity fade composites toward the light page, making the button *paler* on hover:\n${violations.join("\n")}`,
    ).toEqual([]);
  });
});

// ── Rule 5 — gradients stay banned system-wide ──
//
// DESIGN bans gradients outright: the system's richness comes from warm stone
// surfaces, hairlines and one ember accent, and every gradient this repo has
// grown was a workaround for putting copy on raw photography. The dashboard
// hero is the proven case — it full-bled a course thumbnail under a
// `bg-gradient-to-t from-black/70` scrim purely so white text would stay
// legible on top of it, which the redesign replaced with a contained
// thumbnail and text on a real surface.
//
// A text scan is the right tool for the same reason as Rules 2-4: the pattern
// is a string. It can appear in a JSX className, a `cva` base, a plain
// constant, or an inline `style` backgroundImage — and the numbered-palette
// scan (Rule 2) does NOT catch it, because scrims are built from `black`/
// `white`, which have no numbered shades.
//
// Both spellings are banned. Tailwind v4 renamed `bg-gradient-to-*` to
// `bg-linear-*`, so a paste from either era (docs, an LLM, an old file in
// this repo) reaches for a different name for the same thing.
const GRADIENT_PATTERNS = [
  /\bbg-gradient-to-[a-z]+\b/, // Tailwind v3 spelling, still all over the web
  /\bbg-(?:linear|radial|conic)-/, // Tailwind v4 spelling
  /linear-gradient\(|radial-gradient\(|conic-gradient\(/, // raw CSS in a style prop
];

describe("design system — gradients stay banned", () => {
  it("contains no gradient utilities or raw CSS gradients in src/", () => {
    const violations: string[] = [];

    for (const filePath of collectSourceFiles()) {
      const text = stripComments(readFileSync(filePath, "utf-8"));
      for (const pattern of GRADIENT_PATTERNS) {
        const match = text.match(pattern);
        if (match) {
          violations.push(`${toPosixRelative(filePath)}: "${match[0]}"`);
        }
      }
    }

    expect(
      violations,
      `Found ${violations.length} gradient(s) in src/. DESIGN bans gradients system-wide — use a flat surface token (bg-secondary / bg-muted) and, for a course image, CONTAIN the thumbnail instead of scrimming copy over it:\n${violations.join("\n")}`,
    ).toEqual([]);
  });
});
