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

describe("design system — no numbered Tailwind palette classes outside the player", () => {
  it("contains no bg-*/text-*/border-*/etc numbered color utilities in src/ (excluding features/player and test files)", () => {
    const allFiles = collectFiles(SRC_DIR, [".ts", ".tsx"]);

    const targetFiles = allFiles.filter((filePath) => {
      const relPath = toPosixRelative(filePath);
      if (relPath.startsWith("features/player/")) return false;
      if (/\.(test|spec)\.tsx?$/.test(relPath)) return false;
      return true;
    });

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
