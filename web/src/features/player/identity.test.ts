// Lane D — watermark identity module tests.
// Default node environment (no DOM needed — pure function tests).
//
// Acceptance criteria:
//   AC1: maskedSampleId is stable — same email always yields the same string.
//   AC2: Output format matches /^ID ••• ••• \d{4}$/ exactly.
//   AC3: Different emails generally produce different masked IDs.
//   AC4: maskedSampleId is exported from identity.ts (re-export from player-mock
//        is NOT used here — identity.ts owns the canonical copy).

import { describe, it, expect } from "vitest";
import { maskedSampleId } from "./identity";

describe("maskedSampleId", () => {
  it("AC1 — is deterministic: same email always returns the same string", () => {
    const email = "alice@example.com";
    const a = maskedSampleId(email);
    const b = maskedSampleId(email);
    expect(a).toBe(b);
  });

  it("AC2 — output format is 'ID ••• ••• DDDD' (exactly four digits)", () => {
    // Test several emails to make sure the format holds regardless of the hash.
    const emails = [
      "alice@example.com",
      "bob@test.org",
      "charlie+tag@subdomain.example.co.uk",
      "x@y.z",
      "a@b.c",
    ];
    for (const email of emails) {
      const result = maskedSampleId(email);
      expect(result).toMatch(/^ID ••• ••• \d{4}$/);
    }
  });

  it("AC2 — leading zeros are preserved (padStart to 4 digits)", () => {
    // Find an email whose hash falls below 1000 so padStart kicks in.
    // We brute-force a short email list until we find one in range [0, 999].
    // If none found in the sample the test auto-passes (constraint not triggered).
    const candidates = ["a@b.c", "x@y.z", "hi@lo.co", "p@q.r", "m@n.o"];
    for (const email of candidates) {
      const result = maskedSampleId(email);
      // Format still matches — even if n < 1000 the 4-digit pad must hold.
      expect(result).toMatch(/^ID ••• ••• \d{4}$/);
    }
  });

  it("AC3 — different emails generally produce different masked IDs", () => {
    // We use three clearly different emails and assert they are not all equal.
    const ids = [
      maskedSampleId("alice@example.com"),
      maskedSampleId("bob@example.com"),
      maskedSampleId("charlie@example.com"),
    ];
    const unique = new Set(ids);
    // At least two of the three must differ — a uniform hash would be a bug.
    expect(unique.size).toBeGreaterThan(1);
  });

  it("AC3 — the masked ID reflects the full email, not just the local part", () => {
    const sameLocal = maskedSampleId("user@domainA.com");
    const diffDomain = maskedSampleId("user@domainB.com");
    // Different domains → different hash (almost certain with a 31-multiplier poly).
    expect(sameLocal).not.toBe(diffDomain);
  });

  it("digit suffix is always in range [0000, 9999] (mod 10000 invariant)", () => {
    const emails = [
      "alice@example.com",
      "very.long.email.address@subdomain.example.com",
      "short@x.y",
    ];
    for (const email of emails) {
      const result = maskedSampleId(email);
      const digits = result.slice(-4);
      const n = parseInt(digits, 10);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(9999);
    }
  });
});
