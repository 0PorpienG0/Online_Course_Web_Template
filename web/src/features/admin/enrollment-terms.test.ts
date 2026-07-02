import { describe, expect, it } from "vitest";
import { resolveEnrollmentTerms } from "./enrollment-terms";
import type { CoursePolicy } from "./types";

const NOW = new Date("2026-07-01T00:00:00.000Z");

describe("resolveEnrollmentTerms", () => {
  it("lifetime course with no cap -> uncapped, no expiry", () => {
    const course: CoursePolicy = {
      accessType: "lifetime",
      durationDays: null,
      watchTimeCapHours: null,
    };

    const result = resolveEnrollmentTerms(course, undefined, NOW);

    expect(result).toEqual({ watchCapSeconds: null, expiresAt: null });
  });

  it("capped course converts hours to seconds (the only x3600)", () => {
    const course: CoursePolicy = {
      accessType: "lifetime",
      durationDays: null,
      watchTimeCapHours: 10,
    };

    const result = resolveEnrollmentTerms(course, undefined, NOW);

    expect(result.watchCapSeconds).toBe(36000);
    expect(result.expiresAt).toBeNull();
  });

  it("duration course sets expiresAt to now + durationDays exactly", () => {
    const course: CoursePolicy = {
      accessType: "duration",
      durationDays: 30,
      watchTimeCapHours: null,
    };

    const result = resolveEnrollmentTerms(course, undefined, NOW);

    expect(result.expiresAt).toEqual(
      new Date(NOW.getTime() + 30 * 86_400_000),
    );
    expect(result.watchCapSeconds).toBeNull();
  });

  it("override watchTimeCapHours beats course cap", () => {
    const course: CoursePolicy = {
      accessType: "lifetime",
      durationDays: null,
      watchTimeCapHours: 10,
    };

    const result = resolveEnrollmentTerms(
      course,
      { watchTimeCapHours: 5 },
      NOW,
    );

    expect(result.watchCapSeconds).toBe(18000);
  });

  it("explicit override watchTimeCapHours: null forces uncapped even if course had a cap", () => {
    const course: CoursePolicy = {
      accessType: "lifetime",
      durationDays: null,
      watchTimeCapHours: 10,
    };

    const result = resolveEnrollmentTerms(
      course,
      { watchTimeCapHours: null },
      NOW,
    );

    expect(result.watchCapSeconds).toBeNull();
  });

  it("override durationDays beats course durationDays", () => {
    const course: CoursePolicy = {
      accessType: "duration",
      durationDays: 30,
      watchTimeCapHours: null,
    };

    const result = resolveEnrollmentTerms(course, { durationDays: 7 }, NOW);

    expect(result.expiresAt).toEqual(
      new Date(NOW.getTime() + 7 * 86_400_000),
    );
  });

  it("explicit override durationDays: null forces lifetime even if course was duration", () => {
    const course: CoursePolicy = {
      accessType: "duration",
      durationDays: 30,
      watchTimeCapHours: null,
    };

    const result = resolveEnrollmentTerms(course, { durationDays: null }, NOW);

    expect(result.expiresAt).toBeNull();
  });

  it("undefined override fields fall back to course defaults (both set)", () => {
    const course: CoursePolicy = {
      accessType: "duration",
      durationDays: 14,
      watchTimeCapHours: 20,
    };

    const result = resolveEnrollmentTerms(course, {}, NOW);

    expect(result.watchCapSeconds).toBe(72000);
    expect(result.expiresAt).toEqual(
      new Date(NOW.getTime() + 14 * 86_400_000),
    );
  });

  it("defaults `now` to current time when omitted", () => {
    const course: CoursePolicy = {
      accessType: "duration",
      durationDays: 30,
      watchTimeCapHours: null,
    };

    const before = Date.now();
    const result = resolveEnrollmentTerms(course);
    const after = Date.now();

    expect(result.expiresAt).not.toBeNull();
    const expiresMs = result.expiresAt!.getTime();
    expect(expiresMs).toBeGreaterThanOrEqual(before + 30 * 86_400_000);
    expect(expiresMs).toBeLessThanOrEqual(after + 30 * 86_400_000);
  });
});
