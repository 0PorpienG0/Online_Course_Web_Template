import { describe, it, expect } from "vitest";
import { safeReturnTo } from "./safe-returnto";

// LE-2 / LE-7 (★★★) — safe(returnTo). The login redirect-back target comes from a
// user-controlled `?returnTo=` query param, so it is an open-redirect vector: an
// attacker who gets a victim to click `/login?returnTo=//evil.com` would bounce
// them off our own trusted login to evil.com. The guard only ever returns a
// same-origin absolute path (starts with a single "/"), falling back to "/" for
// anything else. This is the full attack matrix.
describe("safeReturnTo", () => {
  it("passes a normal same-origin path through unchanged", () => {
    expect(safeReturnTo("/watch/lesson-1")).toBe("/watch/lesson-1");
    expect(safeReturnTo("/courses/web-development-bootcamp")).toBe(
      "/courses/web-development-bootcamp",
    );
    expect(safeReturnTo("/")).toBe("/");
  });

  it("preserves the query string and hash on an allowed path", () => {
    expect(safeReturnTo("/courses?sort=new#top")).toBe("/courses?sort=new#top");
  });

  it.each([
    ["protocol-relative //evil.com", "//evil.com"],
    ["protocol-relative with path", "//evil.com/watch"],
    ["absolute https URL", "https://evil.com"],
    ["absolute http URL", "http://evil.com/x"],
    ["javascript: scheme", "javascript:alert(1)"],
    ["data: scheme", "data:text/html,evil"],
    ["backslash trick /\\evil", "/\\evil.com"],
    ["backslash anywhere", "/watch\\..\\evil"],
    ["missing leading slash (relative)", "watch/lesson-1"],
    ["bare host", "evil.com"],
    ["leading whitespace", " //evil.com"],
    ["empty string", ""],
    ["null", null],
    ["undefined", undefined],
  ])("rejects %s -> '/'", (_label, input) => {
    expect(safeReturnTo(input)).toBe("/");
  });

  it("honours a custom fallback for rejected input", () => {
    expect(safeReturnTo("//evil.com", "/courses")).toBe("/courses");
    expect(safeReturnTo(null, "/courses")).toBe("/courses");
  });
});
