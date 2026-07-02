import { describe, it, expect, vi, afterEach } from "vitest";
import { generateTempPassword } from "./temp-password";

// T3: pure temp-password generator for admin-direct user registration. Crypto-
// backed (crypto.randomInt + Fisher-Yates), never Math.random. Charset excludes
// visually-ambiguous chars (0/O, 1/l/I) and guarantees at least one char from
// each of lower/upper/digit/symbol so the output always satisfies typical
// password-complexity rules.

const AMBIGUOUS = ["0", "O", "1", "l", "I"];
const LOWER = /[a-z]/;
const UPPER = /[A-Z]/;
const DIGIT = /[0-9]/;
// Symbol = anything that isn't alphanumeric.
const SYMBOL = /[^a-zA-Z0-9]/;

describe("generateTempPassword", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("defaults to length 16", () => {
    expect(generateTempPassword()).toHaveLength(16);
  });

  it.each([12, 20])("returns a string of the requested length (%i)", (length) => {
    expect(generateTempPassword(length)).toHaveLength(length);
  });

  it("throws when length < 12", () => {
    expect(() => generateTempPassword(11)).toThrow();
    expect(() => generateTempPassword(0)).toThrow();
    expect(() => generateTempPassword(-5)).toThrow();
  });

  it("always contains at least one lowercase, one uppercase, one digit, one symbol", () => {
    for (let i = 0; i < 200; i++) {
      const pw = generateTempPassword();
      expect(pw).toMatch(LOWER);
      expect(pw).toMatch(UPPER);
      expect(pw).toMatch(DIGIT);
      expect(pw).toMatch(SYMBOL);
    }
  });

  it("never contains visually-ambiguous excluded chars (0 O 1 l I)", () => {
    for (let i = 0; i < 200; i++) {
      const pw = generateTempPassword();
      for (const ch of AMBIGUOUS) {
        expect(pw.includes(ch)).toBe(false);
      }
    }
  });

  it("generates all-distinct values across many samples (entropy sanity)", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      seen.add(generateTempPassword());
    }
    expect(seen.size).toBe(500);
  });

  it("never calls Math.random", () => {
    const spy = vi.spyOn(Math, "random");
    for (let i = 0; i < 50; i++) {
      generateTempPassword();
    }
    expect(spy).not.toHaveBeenCalled();
  });
});
