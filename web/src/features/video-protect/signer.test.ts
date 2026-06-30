import { describe, it, expect } from "vitest";
import { signDirectoryToken, signPathToken } from "./signer";

// C1/C5 — Pure signer tests. No network, no Bunny creds. Validates the HMAC
// construction is stable, charset-clean, and algorithm-correct against a fixed
// golden vector. Real Bunny match (does this token actually authorise a segment
// fetch on the live CDN?) is validated manually in the C1 spike / DP4 smoke.
//
// Golden vector computed by running the real algorithm locally:
//   key="test-key", videoId="vid123", expires=1700000000
//   message = "/vid123/1700000000"
//   HMAC-SHA256(key="test-key", message) → base64url → prepend "HS256-"
//   expected = "HS256-is2mTKQTdqyZjF8_wVLfFZJVmQmP1X8ZXOt1DS2e1Ow"

describe("signDirectoryToken", () => {
  it("is deterministic — same inputs produce the same token", () => {
    const a = signDirectoryToken("my-secret-key", "abc123", 1700000000);
    const b = signDirectoryToken("my-secret-key", "abc123", 1700000000);
    expect(a).toBe(b);
  });

  it("output is base64url-clean — no +, /, or = characters", () => {
    // Run many different inputs to cover the character distribution.
    const inputs: [string, string, number][] = [
      ["key1", "video1", 1000000000],
      ["key2", "video2", 1700000000],
      ["another-key", "vid-XYZ", 9999999999],
      ["test-key", "vid123", 1700000000],
    ];
    for (const [key, vid, exp] of inputs) {
      const token = signDirectoryToken(key, vid, exp);
      expect(token).not.toMatch(/[+/=]/);
    }
  });

  it("token starts with the HS256- prefix (Bunny advanced-token format)", () => {
    const token = signDirectoryToken("test-key", "vid123", 1700000000);
    expect(token.startsWith("HS256-")).toBe(true);
  });

  it("golden vector — fixed inputs produce the hard-coded expected value", () => {
    // If this test fails, the signing algorithm has changed and any issued
    // tokens on Bunny CDN will no longer match.
    // Computed: HMAC-SHA256(key="test-key", "/vid123/1700000000") → base64url
    const expected = "HS256-is2mTKQTdqyZjF8_wVLfFZJVmQmP1X8ZXOt1DS2e1Ow";
    expect(signDirectoryToken("test-key", "vid123", 1700000000)).toBe(expected);
  });

  it("different expires produces a different token", () => {
    const t1 = signDirectoryToken("key", "vid", 1700000000);
    const t2 = signDirectoryToken("key", "vid", 1700000001);
    expect(t1).not.toBe(t2);
  });

  it("different videoId produces a different token", () => {
    const t1 = signDirectoryToken("key", "vid-a", 1700000000);
    const t2 = signDirectoryToken("key", "vid-b", 1700000000);
    expect(t1).not.toBe(t2);
  });

  it("different securityKey produces a different token", () => {
    const t1 = signDirectoryToken("key-a", "vid", 1700000000);
    const t2 = signDirectoryToken("key-b", "vid", 1700000000);
    expect(t1).not.toBe(t2);
  });
});

// signPathToken — generalised signer for arbitrary path prefixes.
//
// Golden vector for seek prefix computed by running the real algorithm locally:
//   key="test-key", pathPrefix="/vid123/seek/", expires=1700000000
//   message = "/vid123/seek/1700000000"
//   HMAC-SHA256(key="test-key", message) → base64url → prepend "HS256-"
//   expected = "HS256-JFhpCtqpcfpKsjg5t8s6FxEFSWekUszPJzlDaSjRPvk"

describe("signPathToken", () => {
  it("is deterministic — same inputs produce the same token", () => {
    const a = signPathToken("my-secret-key", "/abc123/", 1700000000);
    const b = signPathToken("my-secret-key", "/abc123/", 1700000000);
    expect(a).toBe(b);
  });

  it("output is base64url-clean — no +, /, or = characters", () => {
    // Run across multiple prefixes and expiry values to cover the character
    // distribution.
    const inputs: [string, string, number][] = [
      ["key1", "/video1/", 1000000000],
      ["key2", "/video2/seek/", 1700000000],
      ["another-key", "/vid-XYZ/", 9999999999],
      ["test-key", "/vid123/seek/", 1700000000],
    ];
    for (const [key, prefix, exp] of inputs) {
      const token = signPathToken(key, prefix, exp);
      expect(token).not.toMatch(/[+/=]/);
    }
  });

  it("token starts with the HS256- prefix (Bunny advanced-token format)", () => {
    const token = signPathToken("test-key", "/vid123/seek/", 1700000000);
    expect(token.startsWith("HS256-")).toBe(true);
  });

  it("golden vector (seek prefix) — fixed inputs produce the hard-coded expected value", () => {
    // If this test fails, the signing algorithm has changed.
    // Computed: HMAC-SHA256(key="test-key", "/vid123/seek/1700000000") → base64url
    const expected = "HS256-JFhpCtqpcfpKsjg5t8s6FxEFSWekUszPJzlDaSjRPvk";
    expect(signPathToken("test-key", "/vid123/seek/", 1700000000)).toBe(expected);
  });

  it("different prefix → different token (narrower path yields different HMAC)", () => {
    const seekToken = signPathToken("test-key", "/vid123/seek/", 1700000000);
    const dirToken = signDirectoryToken("test-key", "vid123", 1700000000);
    expect(seekToken).not.toBe(dirToken);
  });

  it("delegation equivalence — signDirectoryToken delegates to signPathToken", () => {
    const cases: [string, string, number][] = [
      ["test-key", "vid123", 1700000000],
      ["another-key", "vid-XYZ", 9999999999],
      ["key1", "video1", 1000000000],
    ];
    for (const [key, vid, exp] of cases) {
      expect(signDirectoryToken(key, vid, exp)).toBe(
        signPathToken(key, `/${vid}/`, exp),
      );
    }
  });
});
