import { describe, it, expect } from "vitest";

import { attestPlaybackContext, type AttestResult } from "./attest";

describe("attestPlaybackContext", () => {
  it("no-op contract: always returns ok:true for an arbitrary Request", async () => {
    const request = new Request("https://example.com/api/video-protect/mint", {
      method: "POST",
    });

    const result = await attestPlaybackContext(request);

    expect(result).toEqual({ ok: true });
  });

  it("no-op contract: still returns ok:true regardless of headers present", async () => {
    const request = new Request(
      "https://example.com/api/video-protect/heartbeat",
      {
        method: "POST",
        headers: { "x-shell-signature": "not-actually-checked" },
      },
    );

    const result = await attestPlaybackContext(request);

    expect(result).toEqual({ ok: true });
  });

  it("type-level: AttestResult union includes the future unattested shape", () => {
    // Runtime behavior does NOT produce this branch yet (fail-open no-op).
    // This assertion only documents that call sites are wired for it: the
    // shape below must type-check as a valid AttestResult so the routes'
    // `!result.ok` handling compiles against the real future implementation.
    const future: AttestResult = { ok: false, reason: "unattested" };
    expect(future).toEqual({ ok: false, reason: "unattested" });
  });
});
