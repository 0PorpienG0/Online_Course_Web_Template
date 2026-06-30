import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/shared/db/client", () => ({ prisma: {} }));

import { mintThumbToken } from "./stores";
import { signPathToken } from "./signer";
import { THUMB_TOKEN_TTL_SECONDS } from "./constants";

describe("mintThumbToken", () => {
  let savedKey: string | undefined;

  beforeEach(() => {
    savedKey = process.env.BUNNY_TOKEN_AUTH_KEY;
    vi.useFakeTimers();
  });

  afterEach(() => {
    if (savedKey === undefined) {
      delete process.env.BUNNY_TOKEN_AUTH_KEY;
    } else {
      process.env.BUNNY_TOKEN_AUTH_KEY = savedKey;
    }
    vi.useRealTimers();
  });

  it("returns misconfigured when BUNNY_TOKEN_AUTH_KEY is unset", () => {
    delete process.env.BUNNY_TOKEN_AUTH_KEY;
    const result = mintThumbToken("vid123");
    expect(result).toEqual({ ok: false, reason: "misconfigured" });
  });

  it("happy path: ok=true with correct thumbExpires and thumbToken", () => {
    process.env.BUNNY_TOKEN_AUTH_KEY = "test-key";
    vi.setSystemTime(new Date(1700000000 * 1000));

    const result = mintThumbToken("vid123");

    expect(result.ok).toBe(true);
    if (!result.ok) return; // narrow type

    const expectedExpires = 1700000000 + THUMB_TOKEN_TTL_SECONDS; // 1700021600
    expect(result.thumbExpires).toBe(expectedExpires);
    expect(result.thumbToken).toBe(
      signPathToken("test-key", "/vid123/seek/", expectedExpires),
    );
    // Extra anchor: assert against the literal pre-computed value
    expect(result.thumbToken).toBe("HS256-nVs-wz0iENDfrzP8Ol3HUJRIHra34l6STeRnFcJlRkc");
  });

  it("seek-scoped token differs from directory-scoped token", () => {
    process.env.BUNNY_TOKEN_AUTH_KEY = "test-key";
    vi.setSystemTime(new Date(1700000000 * 1000));

    const result = mintThumbToken("vid123");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const directoryToken = signPathToken(
      "test-key",
      "/vid123/",
      1700000000 + THUMB_TOKEN_TTL_SECONDS,
    );
    expect(result.thumbToken).not.toBe(directoryToken);
  });

  it("deterministic: two calls at same frozen time produce identical results", () => {
    process.env.BUNNY_TOKEN_AUTH_KEY = "test-key";
    vi.setSystemTime(new Date(1700000000 * 1000));

    const r1 = mintThumbToken("vid123");
    const r2 = mintThumbToken("vid123");

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;

    expect(r1.thumbToken).toBe(r2.thumbToken);
    expect(r1.thumbExpires).toBe(r2.thumbExpires);
  });
});
