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

// ── Rule 1 — every brand-family token's oklch literal is declared exactly once ──

const BRAND_TOKENS = ["--brand", "--brand-hover", "--brand-soft", "--brand-ink", "--on-brand"];

describe("design system — brand tokens declared exactly once (globals.css)", () => {
  const cssText = readFileSync(GLOBALS_CSS_PATH, "utf-8");

  // Isolate the :root block body. globals.css has no nested braces inside
  // :root, so a non-greedy match up to the first closing brace is exact.
  const rootBlockMatch = cssText.match(/:root\s*\{([^}]*)\}/);
  if (!rootBlockMatch) {
    throw new Error("Could not find a :root block in globals.css — has the file structure changed?");
  }
  const rootBlock = rootBlockMatch[1];

  it.each(BRAND_TOKENS)("%s's literal value appears exactly once in the whole file", (token) => {
    // Anchor on the exact token name followed immediately by ':' at the
    // start of a declaration line, so e.g. "--brand:" cannot also match
    // "--brand-hover:" / "--brand-soft:" / "--brand-ink:" (all share the
    // "--brand" prefix as substrings).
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

// ── Rule 1b — success-ink is declared exactly once (globals.css) ──
//
// Same "declared once, referenced everywhere via var()" invariant as the
// ember family above, and the same regex approach, but kept as its own
// describe block rather than folded into EMBER_TOKENS: that array and its
// describe title are specifically scoped to the ember family.

describe("design system — success-ink token declared exactly once (globals.css)", () => {
  const cssText = readFileSync(GLOBALS_CSS_PATH, "utf-8");

  const rootBlockMatch = cssText.match(/:root\s*\{([^}]*)\}/);
  if (!rootBlockMatch) {
    throw new Error("Could not find a :root block in globals.css — has the file structure changed?");
  }
  const rootBlock = rootBlockMatch[1];

  it("--success-ink's literal value appears exactly once in the whole file", () => {
    const token = "--success-ink";
    const declRegex = new RegExp(`^\\s*${escapeRegExp(token)}:\\s*([^;]+);`, "m");
    const declMatch = rootBlock.match(declRegex);

    expect(
      declMatch,
      `Could not find a "${token}:" declaration inside the :root block of globals.css.`,
    ).not.toBeNull();

    const value = declMatch![1].trim();

    const count = cssText.split(value).length - 1;

    expect(
      count,
      `Expected ${token}'s value ${value} to appear exactly once in globals.css (declared once, referenced everywhere else via var(${token})), but found it ${count} time(s). Replace the extra literal copies with var(${token}).`,
    ).toBe(1);
  });
});

// ── success-ink passes WCAG AA as TEXT — independent contrast verification ──
//
// success (#3E9B6C) measures 3.44:1 against white and fails the 4.5:1 AA text
// floor (it was a documented "phantom failure" — success only ever appeared
// as a progress-bar fill, never as text). success-ink is the same darken-for-
// AA fix already applied once for ember (ember/ember-ink): a text-safe
// variant that stays on the same hue. This test does its own WCAG relative-
// luminance math from raw sRGB — it is not a rubber stamp of a precomputed
// number, it recomputes the ratio from the hex channels every run.

function srgbChannelToLinear(channel8bit: number): number {
  const c = channel8bit / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const normalized = hex.replace("#", "");
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);

  const R = srgbChannelToLinear(r);
  const G = srgbChannelToLinear(g);
  const B = srgbChannelToLinear(b);

  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

const SUCCESS_INK_HEX = "#2F7551";
const SURFACE_HEX = "#FFFFFF"; // card/surface
const PAGE_BG_HEX = "#FBFAF8"; // page background

describe("design system — success-ink passes WCAG AA (4.5:1) as text", () => {
  it("contrasts >= 4.5:1 against the surface/card background (#FFFFFF)", () => {
    const ratio = contrastRatio(SUCCESS_INK_HEX, SURFACE_HEX);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it("contrasts >= 4.5:1 against the page background (#FBFAF8)", () => {
    const ratio = contrastRatio(SUCCESS_INK_HEX, PAGE_BG_HEX);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it("fails to clear 4.5:1 for the un-darkened success token (#3E9B6C) — the reason success-ink exists", () => {
    // Documents why this token was needed: plain `success` genuinely fails
    // AA as text. If this assertion ever starts failing, `success` itself
    // changed and this whole justification should be re-examined.
    const ratio = contrastRatio("#3E9B6C", SURFACE_HEX);
    expect(ratio).toBeLessThan(4.5);
  });
});

// ── Rule 3 — the sidebar has no private token tier ──

// The sidebar speaks the app's vocabulary. It once carried eight `--sidebar-*`
// tokens with `--color-sidebar-*` Tailwind bridges, and app-sidebar.tsx used
// NONE of them: every value was either an ember alias
// (`--sidebar-primary: var(--ember)`) or a duplicate of an app token. A
// component-private colour tier only earns its keep if that component
// recolours independently of the app; this one never did.
//
// This rule is not redundant with Rule 1. Rule 1 counts *ember literals*, so
// it was structurally blind to the real landmine this tier carried: the
// `.dark` block held an unmigrated shadcn default,
// `--sidebar-primary: oklch(0.488 0.243 264.376)` — a BLUE (hue 264) against
// DESIGN.md's dark ember. Inert while the app is light-only, and invisible to
// a rule that only looks for ember values.
describe("design system — the sidebar carries no private token tier", () => {
  const cssText = readFileSync(GLOBALS_CSS_PATH, "utf-8");

  it("declares no --sidebar-* custom properties in globals.css", () => {
    const declarations = cssText.match(/^\s*--sidebar[\w-]*\s*:/gm) ?? [];

    expect(
      declarations.map((d) => d.trim()),
      `Found ${declarations.length} --sidebar-* declaration(s) in globals.css. The sidebar speaks the app vocabulary (--background, --muted, --ember, ...); a sidebar-private tier only earns keep if the sidebar recolours independently of the app.`,
    ).toEqual([]);
  });

  it("exposes no --color-sidebar-* Tailwind bridges in globals.css", () => {
    const bridges = cssText.match(/^\s*--color-sidebar[\w-]*\s*:/gm) ?? [];

    expect(
      bridges.map((b) => b.trim()),
      `Found ${bridges.length} --color-sidebar-* @theme bridge(s) in globals.css. Without them Tailwind cannot generate bg-sidebar/text-sidebar-foreground/etc, which is the point: the tier is gone.`,
    ).toEqual([]);
  });

  it("uses no sidebar-tier utility classes anywhere in src/", () => {
    const sidebarUtilityRegex = new RegExp(
      `\\b(?:${UTILITY_PREFIXES.join("|")})-sidebar(?:-[\\w-]+)?(?:\\/\\d+(?:\\.\\d+)?)?(?!\\w)`,
      "g",
    );

    // Exclude test files, exactly as Rule 2 does — otherwise this very file
    // matches itself: the prose and failure messages above name the banned
    // classes in order to explain them.
    const targetFiles = collectFiles(SRC_DIR, [".ts", ".tsx"]).filter(
      (filePath) => !/\.(test|spec)\.tsx?$/.test(toPosixRelative(filePath)),
    );

    const violations: string[] = [];
    for (const filePath of targetFiles) {
      const matches = readFileSync(filePath, "utf-8").match(sidebarUtilityRegex);
      if (matches) {
        for (const match of matches) {
          violations.push(`${toPosixRelative(filePath)}: "${match}"`);
        }
      }
    }

    expect(
      violations,
      `Found ${violations.length} sidebar-tier utility class(es). Use the app token instead (bg-background, text-foreground, border-border, ...):\n${violations.join("\n")}`,
    ).toEqual([]);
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
      `Found ${violations.length} numbered Tailwind palette class(es) outside the design system's scope. Use a design-system token (e.g. var(--brand), bg-primary, text-muted-foreground) instead of a raw numbered palette utility:\n${violations.join("\n")}`,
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

// DESIGN v2.0 (N00) sanctions a few gradients and nothing else: the generated
// placeholder course art (poster cover, history thumb, course tile) and the
// account avatar's today's-goal ring. The home band lives in globals.css.
const N00_GRADIENT_EXCEPTIONS = new Set([
  "features/dashboard/home/course-cover.tsx",
  "features/dashboard/home/course-thumb.tsx",
  "features/dashboard/home/history-card.tsx",
  "features/sidebar/nav-auth.tsx",
]);

describe("design system — gradients stay banned", () => {
  it("contains no gradient utilities or raw CSS gradients in src/", () => {
    const violations: string[] = [];

    for (const filePath of collectSourceFiles()) {
      if (N00_GRADIENT_EXCEPTIONS.has(toPosixRelative(filePath))) continue;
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

// ── Rule 6 — the player's --player-* tokens are declared exactly once ──
//
// The video player is DESIGN.md's one "always-dark" exception, and its
// chrome (bottom-sheet.tsx, control-bar.tsx, scrubber.tsx,
// watermark-overlay.tsx) shipped 100% literal hex, on purpose, until this
// tier existed. Same invariant as EMBER_TOKENS above, same regex approach:
// each token's literal must appear exactly once in globals.css (declared in
// :root, referenced everywhere else via var()).

const PLAYER_TOKENS = [
  "--player-surface",
  "--player-ink",
  "--player-ink-muted",
  "--player-border",
  "--player-scrim",
  "--player-accent",
];

describe("design system — player tokens declared exactly once (globals.css)", () => {
  const cssText = readFileSync(GLOBALS_CSS_PATH, "utf-8");

  const rootBlockMatch = cssText.match(/:root\s*\{([^}]*)\}/);
  if (!rootBlockMatch) {
    throw new Error("Could not find a :root block in globals.css — has the file structure changed?");
  }
  const rootBlock = rootBlockMatch[1];

  it.each(PLAYER_TOKENS)("%s's literal value appears exactly once in the whole file", (token) => {
    // Anchor on the exact token name followed immediately by ':' at the start
    // of a declaration line, so e.g. "--player-ink:" cannot also match
    // "--player-ink-muted:" (both share the "--player-ink" prefix).
    const declRegex = new RegExp(`^\\s*${escapeRegExp(token)}:\\s*([^;]+);`, "m");
    const declMatch = rootBlock.match(declRegex);

    expect(
      declMatch,
      `Could not find a "${token}:" declaration inside the :root block of globals.css.`,
    ).not.toBeNull();

    const value = declMatch![1].trim();

    const count = cssText.split(value).length - 1;

    expect(
      count,
      `Expected ${token}'s value ${value} to appear exactly once in globals.css (declared once, referenced everywhere else via var(${token})), but found it ${count} time(s). Replace the extra literal copies with var(${token}).`,
    ).toBe(1);
  });
});

// ── Rule 7 — the player's old literal hexes are gone from features/player/ ──
//
// Source-scans features/player/**/*.tsx as TEXT (same technique as Rule 2 —
// this is not a render/import test) and fails if any of the four retired
// literals is still present outside a comment. The comments themselves are
// allowed to name the old hex while explaining the migration (same
// stripComments carve-out Rule 3/4/5 use), which is why this scan strips
// comments before matching, unlike a plain grep.

const RETIRED_PLAYER_HEXES = ["#181c24", "#f4f5f7", "#9aa0ad", "#ff3b30"];

function collectPlayerFiles(): string[] {
  const playerDir = fileURLToPath(new URL("./features/player/", import.meta.url));
  return collectFiles(playerDir, [".tsx", ".ts"]).filter(
    (filePath) => !/\.(test|spec)\.tsx?$/.test(toPosixRelative(filePath)),
  );
}

describe("design system — the player's retired literal hexes are gone (features/player/)", () => {
  it.each(RETIRED_PLAYER_HEXES)("contains no %s outside a comment", (hex) => {
    const violations: string[] = [];

    for (const filePath of collectPlayerFiles()) {
      const text = stripComments(readFileSync(filePath, "utf-8"));
      if (text.includes(hex)) {
        violations.push(toPosixRelative(filePath));
      }
    }

    expect(
      violations,
      `Found the retired literal "${hex}" in ${violations.length} file(s) in features/player/. Use the matching --player-* token instead (bg-player-surface, text-player-ink, text-player-ink-muted, bg-player-accent):\n${violations.join("\n")}`,
    ).toEqual([]);
  });
});

// ── --player-accent clears its two contrast floors — independent verification ──
//
// --player-accent replaces the old literal #ff3b30, which is used two ways in
// the player chrome, each with its own WCAG floor:
//   - as a FILL (scrubber progress bar + knob) against the near-black player
//     surface — SC 1.4.11 non-text contrast, >= 3:1
//   - as a fill with WHITE TEXT on top (the watermark badge's initials) —
//     WCAG AA text contrast, >= 4.5:1, the same floor success-ink proves above
//
// This recomputes both ratios from raw sRGB math (own copy of the
// relativeLuminance/contrastRatio helpers above — they are module-private,
// not exported) rather than trusting a comment. It also documents that the
// OLD color genuinely failed the text floor, which is why this token exists.

const PLAYER_ACCENT_HEX = "#c14a00";
const PLAYER_SURFACE_HEX = "#181c24";
const OLD_PLAYER_ACCENT_HEX = "#ff3b30";

describe("design system — player-accent clears its two contrast floors", () => {
  it("contrasts >= 3:1 as a FILL against the player surface (#181c24) — SC 1.4.11", () => {
    const ratio = contrastRatio(PLAYER_ACCENT_HEX, PLAYER_SURFACE_HEX);
    expect(ratio).toBeGreaterThanOrEqual(3);
  });

  it("contrasts >= 4.5:1 as WHITE TEXT on top of the fill (#FFFFFF) — WCAG AA text", () => {
    const ratio = contrastRatio(PLAYER_ACCENT_HEX, "#FFFFFF");
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it("fails to clear 4.5:1 for the old #ff3b30 as white text — the reason player-accent exists", () => {
    const ratio = contrastRatio(OLD_PLAYER_ACCENT_HEX, "#FFFFFF");
    expect(ratio).toBeLessThan(4.5);
  });
});
