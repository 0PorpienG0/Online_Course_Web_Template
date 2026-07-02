// T3: pure temp-password generator for admin-direct user registration. The
// admin registers a brand-new student and the temp password is shown ONCE on
// screen (admin passes it out-of-band) — this module only produces the string;
// it never logs it, never touches I/O, never persists anything.
//
// Randomness MUST come from node:crypto (randomInt), never Math.random — it is
// not cryptographically secure and would make generated passwords guessable.
// The charset excludes visually-ambiguous characters (0/O, 1/l/I) so a temp
// password read aloud or hand-copied doesn't get transcribed wrong. At least
// one char from each of lower/upper/digit/symbol is force-included so the
// result always satisfies typical complexity policies, then the whole string
// is Fisher-Yates shuffled (crypto-backed) so the forced chars aren't
// predictably in the first four positions.

import { randomInt } from "crypto";

const MIN_LENGTH = 12;
const DEFAULT_LENGTH = 16;

// Ambiguous chars excluded: 0/O, 1/l/I.
const LOWER = "abcdefghijkmnopqrstuvwxyz"; // no 'l'
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 'I', 'O'
const DIGITS = "23456789"; // no '0', '1'
const SYMBOLS = "!@#$%^&*-_=+?";

const ALL = LOWER + UPPER + DIGITS + SYMBOLS;

const CATEGORIES = [LOWER, UPPER, DIGITS, SYMBOLS];

function pickFrom(charset: string): string {
  return charset[randomInt(charset.length)];
}

/** Crypto-backed Fisher-Yates shuffle (in place). */
function shuffle(chars: string[]): void {
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
}

/**
 * Generate a cryptographically-random temporary password.
 *
 * @param length Desired length; defaults to 16, must be >= 12 (throws otherwise).
 */
export function generateTempPassword(length: number = DEFAULT_LENGTH): string {
  if (length < MIN_LENGTH) {
    throw new Error(`generateTempPassword: length must be >= ${MIN_LENGTH}, got ${length}`);
  }

  // One guaranteed char per category, then fill the rest from the full charset.
  const chars = CATEGORIES.map(pickFrom);
  for (let i = chars.length; i < length; i++) {
    chars.push(pickFrom(ALL));
  }

  shuffle(chars);

  return chars.join("");
}
