import { describe, it, expect, vi, afterEach } from "vitest";

import {
  attestPlaybackContext,
  ATTEST_FRESHNESS_SECONDS,
  type AttestResult,
} from "./attest";
import { buildAttestMessage, signAttestMessage } from "./attest-hmac";

// T2 — real HMAC verification behind ATTEST_ENFORCE (default OFF/fail-open).
// See attest.ts file header for the full cutover contract this protects.

const SECRET = "test-shell-secret";
const METHOD = "POST";
const PATH = "/api/video-protect/mint";

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

type Overrides = {
  platform?: string;
  version?: string;
  timestamp?: number | string;
  signature?: string;
  omit?: Array<"platform" | "version" | "timestamp" | "signature">;
};

const HEADER_KEY: Record<string, string> = {
  platform: "x-shell-platform",
  version: "x-shell-version",
  timestamp: "x-shell-ts",
  signature: "x-shell-sig",
};

/** Build a Request signed with SECRET by default. `timestamp` drives both
 * the header value sent AND the value embedded in the signed message (via
 * Number(...)) — so a deliberately non-integer timestamp still produces a
 * signature that verifies, isolating the "ts must be an integer" check from
 * the "signature must verify" check. */
function makeRequest(overrides: Overrides = {}): Request {
  const platform = overrides.platform ?? "electron";
  const version = overrides.version ?? "1.0.0";
  const timestamp = overrides.timestamp ?? nowSeconds();
  const timestampForSigning =
    typeof timestamp === "number" ? timestamp : Number(timestamp);

  const message = buildAttestMessage({
    method: METHOD,
    path: PATH,
    timestamp: timestampForSigning,
    platform,
    version,
  });
  const signature = overrides.signature ?? signAttestMessage(SECRET, message);

  const headers: Record<string, string> = {
    "x-shell-platform": platform,
    "x-shell-version": version,
    "x-shell-ts": String(timestamp),
    "x-shell-sig": signature,
  };

  for (const key of overrides.omit ?? []) {
    delete headers[HEADER_KEY[key]];
  }

  return new Request(`https://example.com${PATH}`, {
    method: METHOD,
    headers,
  });
}

describe("attestPlaybackContext", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("exports the freshness constant as 60 seconds", () => {
    expect(ATTEST_FRESHNESS_SECONDS).toBe(60);
  });

  it("type-level: AttestResult union covers unattested and outdated", () => {
    const unattested: AttestResult = { ok: false, reason: "unattested" };
    const outdated: AttestResult = { ok: false, reason: "outdated" };
    expect(unattested.ok).toBe(false);
    expect(outdated.ok).toBe(false);
  });

  describe("ATTEST_ENFORCE off (default) — fail-open", () => {
    it("CRITICAL: bare request, no headers, no env set -> ok:true, logs nothing", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const request = new Request(`https://example.com${PATH}`, {
        method: METHOD,
      });

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: true });
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it("invalid attest headers present -> still ok:true, but warns would-reject", async () => {
      vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const request = makeRequest({ signature: "ab".repeat(32) });

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: true });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0][0]).toMatch(
        /^\[attest\] would-reject \(enforce off\):/,
      );
    });

    it("valid headers -> ok:true, no would-reject warn", async () => {
      vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const request = makeRequest();

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: true });
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe("ATTEST_ENFORCE on", () => {
    for (const flagValue of ["1", "true"]) {
      it(`fully valid signed request -> ok:true (flag="${flagValue}")`, async () => {
        vi.stubEnv("ATTEST_ENFORCE", flagValue);
        vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
        const request = makeRequest();

        const result = await attestPlaybackContext(request);

        expect(result).toEqual({ ok: true });
      });
    }

    it("missing headers -> unattested", async () => {
      vi.stubEnv("ATTEST_ENFORCE", "1");
      vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
      const request = makeRequest({ omit: ["signature"] });

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: false, reason: "unattested" });
    });

    it("bad signature -> unattested", async () => {
      vi.stubEnv("ATTEST_ENFORCE", "1");
      vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
      const request = makeRequest({ signature: "ab".repeat(32) });

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: false, reason: "unattested" });
    });

    it("tampered field (platform differs from what was signed) -> unattested", async () => {
      vi.stubEnv("ATTEST_ENFORCE", "1");
      vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
      const ts = nowSeconds();
      const message = buildAttestMessage({
        method: METHOD,
        path: PATH,
        timestamp: ts,
        platform: "electron",
        version: "1.0.0",
      });
      const signature = signAttestMessage(SECRET, message);
      const request = new Request(`https://example.com${PATH}`, {
        method: METHOD,
        headers: {
          "x-shell-platform": "android", // tampered after signing
          "x-shell-version": "1.0.0",
          "x-shell-ts": String(ts),
          "x-shell-sig": signature,
        },
      });

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: false, reason: "unattested" });
    });

    it("timestamp 61s in the past -> unattested", async () => {
      vi.stubEnv("ATTEST_ENFORCE", "1");
      vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
      const request = makeRequest({ timestamp: nowSeconds() - 61 });

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: false, reason: "unattested" });
    });

    it("timestamp 61s in the future -> unattested", async () => {
      vi.stubEnv("ATTEST_ENFORCE", "1");
      vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
      const request = makeRequest({ timestamp: nowSeconds() + 61 });

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: false, reason: "unattested" });
    });

    it("timestamp ~30s old -> ok", async () => {
      vi.stubEnv("ATTEST_ENFORCE", "1");
      vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
      const request = makeRequest({ timestamp: nowSeconds() - 30 });

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: true });
    });

    it("non-integer ts -> unattested", async () => {
      vi.stubEnv("ATTEST_ENFORCE", "1");
      vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
      const request = makeRequest({ timestamp: "not-a-number" });

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: false, reason: "unattested" });
    });

    it("secret env missing -> unattested", async () => {
      vi.stubEnv("ATTEST_ENFORCE", "1");
      // ATTEST_SHELL_SECRET intentionally left unset.
      const request = makeRequest();

      const result = await attestPlaybackContext(request);

      expect(result).toEqual({ ok: false, reason: "unattested" });
    });

    describe("ATTEST_MIN_VERSION wall", () => {
      it("signed version below min -> outdated", async () => {
        vi.stubEnv("ATTEST_ENFORCE", "1");
        vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
        vi.stubEnv("ATTEST_MIN_VERSION", "1.2.0");
        const request = makeRequest({ version: "1.1.9" });

        const result = await attestPlaybackContext(request);

        expect(result).toEqual({ ok: false, reason: "outdated" });
      });

      it("signed version equal to min -> ok", async () => {
        vi.stubEnv("ATTEST_ENFORCE", "1");
        vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
        vi.stubEnv("ATTEST_MIN_VERSION", "1.2.0");
        const request = makeRequest({ version: "1.2.0" });

        const result = await attestPlaybackContext(request);

        expect(result).toEqual({ ok: true });
      });

      it("signed version numerically greater (not lexicographically) -> ok", async () => {
        vi.stubEnv("ATTEST_ENFORCE", "1");
        vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
        vi.stubEnv("ATTEST_MIN_VERSION", "1.2.0");
        const request = makeRequest({ version: "1.10.0" });

        const result = await attestPlaybackContext(request);

        expect(result).toEqual({ ok: true });
      });

      it("garbage version string, validly signed -> outdated", async () => {
        vi.stubEnv("ATTEST_ENFORCE", "1");
        vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
        vi.stubEnv("ATTEST_MIN_VERSION", "1.2.0");
        const request = makeRequest({ version: "abc" });

        const result = await attestPlaybackContext(request);

        expect(result).toEqual({ ok: false, reason: "outdated" });
      });

      it("min-version unset -> no wall, even for a low version", async () => {
        vi.stubEnv("ATTEST_ENFORCE", "1");
        vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
        const request = makeRequest({ version: "0.0.1" });

        const result = await attestPlaybackContext(request);

        expect(result).toEqual({ ok: true });
      });

      it("invalid signature with a low version -> unattested, NOT outdated (forge-proofing)", async () => {
        vi.stubEnv("ATTEST_ENFORCE", "1");
        vi.stubEnv("ATTEST_SHELL_SECRET", SECRET);
        vi.stubEnv("ATTEST_MIN_VERSION", "1.2.0");
        const request = makeRequest({
          version: "0.0.1",
          signature: "ab".repeat(32),
        });

        const result = await attestPlaybackContext(request);

        expect(result).toEqual({ ok: false, reason: "unattested" });
      });
    });
  });
});
