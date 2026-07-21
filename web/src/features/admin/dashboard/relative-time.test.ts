import { describe, expect, it } from "vitest";

import { formatThaiRelative } from "./relative-time";

describe("formatThaiRelative", () => {
  const now = new Date("2026-07-17T12:00:00Z");

  it("uses seconds for a past time under a minute", () => {
    const from = new Date(now.getTime() - 5 * 1000);
    const result = formatThaiRelative(from, now);

    expect(result).not.toBe("");
    expect(result).toContain("5");
    expect(result).toContain("วินาที");
  });

  it("uses minutes for a past time under an hour", () => {
    const from = new Date(now.getTime() - 5 * 60 * 1000);
    const result = formatThaiRelative(from, now);

    expect(result).toContain("5");
    expect(result).toContain("นาที");
    expect(result).not.toContain("วินาที");
  });

  it("uses hours for a past time under a day", () => {
    const from = new Date(now.getTime() - 5 * 60 * 60 * 1000);
    const result = formatThaiRelative(from, now);

    expect(result).toContain("5");
    expect(result).toContain("ชั่วโมง");
  });

  it("uses days for a past time of a day or more", () => {
    const from = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
    const result = formatThaiRelative(from, now);

    expect(result).toContain("5");
    expect(result).toContain("วัน");
  });

  it("boundary: exactly 60s selects minutes, not seconds", () => {
    const from = new Date(now.getTime() - 60 * 1000);
    const result = formatThaiRelative(from, now);

    expect(result).toContain("นาที");
  });

  it("boundary: just under 60s selects seconds", () => {
    const from = new Date(now.getTime() - 59 * 1000);
    const result = formatThaiRelative(from, now);

    expect(result).toContain("วินาที");
  });

  it("boundary: exactly 60 minutes selects hours, not minutes", () => {
    const from = new Date(now.getTime() - 60 * 60 * 1000);
    const result = formatThaiRelative(from, now);

    expect(result).toContain("ชั่วโมง");
  });

  it("boundary: exactly 24 hours selects the day unit, not hours", () => {
    // numeric:"auto" renders exactly ±1 day idiomatically ("เมื่อวาน" /
    // "yesterday") rather than "1 วันที่แล้ว" — still the "day" unit, just not
    // a literal "วัน" substring. Assert the day-unit idiom, and that it did
    // NOT fall through to the hour unit.
    const from = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const result = formatThaiRelative(from, now);

    expect(result).toBe("เมื่อวาน");
    expect(result).not.toContain("ชั่วโมง");
  });

  it("several days out selects days with a literal digit + 'วัน'", () => {
    // numeric:"auto" swaps in idioms ("เมื่อวาน" / "เมื่อวานซืน") for ±1/±2
    // days too, so use a magnitude large enough to force the numeric form.
    const from = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
    const result = formatThaiRelative(from, now);

    expect(result).toContain("5");
    expect(result).toContain("วัน");
  });

  it("produces a Thai (non-Latin-script) string", () => {
    const from = new Date(now.getTime() - 30 * 1000);
    const result = formatThaiRelative(from, now);

    expect(result).toMatch(/[฀-๿]/);
  });

  it("a future time reads differently from a past time (no 'ago' framing)", () => {
    const past = formatThaiRelative(new Date(now.getTime() - 5 * 1000), now);
    const future = formatThaiRelative(new Date(now.getTime() + 5 * 1000), now);

    expect(future).not.toBe(past);
  });
});
