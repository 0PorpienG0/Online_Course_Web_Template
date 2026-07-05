import { describe, it, expect } from "vitest";
import { slugify, nextSlug } from "./slug-core";

// T2: pure slug generation. No I/O, no imports of anything runtime.
// slugify is best-effort/readable; uniqueness itself is handled by
// create-course-core's insert+retry loop via nextSlug, not by this module.

describe("slugify", () => {
  it("lowercases and kebab-cases a simple title", () => {
    expect(slugify("Intro To React")).toBe("intro-to-react");
  });

  it("collapses runs of non-alphanumeric characters into a single dash", () => {
    expect(slugify("React!!  &&  Redux___Basics")).toBe("react-redux-basics");
  });

  it("strips leading and trailing dashes", () => {
    expect(slugify("  --Hello World--  ")).toBe("hello-world");
  });

  it("empty/punctuation-only title falls back to a stable non-empty default", () => {
    expect(slugify("")).toBe("course");
    expect(slugify("   ")).toBe("course");
    expect(slugify("!!!???...")).toBe("course");
  });

  it("Thai/unicode-only title strips to empty and falls back to the default", () => {
    expect(slugify("บทเรียน")).toBe("course");
  });

  it("truncates very long titles to at most 60 characters", () => {
    const longTitle = "a".repeat(200);
    const result = slugify(longTitle);
    expect(result.length).toBeLessThanOrEqual(60);
    expect(result).toBe("a".repeat(60));
  });

  it("truncation does not leave a trailing dash", () => {
    // Construct a title whose 60-char truncation point lands mid-separator.
    const words = Array.from({ length: 30 }, (_, i) => `word${i}`);
    const title = words.join(" "); // plenty long, spaces at regular intervals
    const result = slugify(title);
    expect(result.length).toBeLessThanOrEqual(60);
    expect(result.endsWith("-")).toBe(false);
  });
});

describe("nextSlug", () => {
  it("attempt 0 returns the base unchanged", () => {
    expect(nextSlug("intro-to-react", 0)).toBe("intro-to-react");
  });

  it("attempt 1 returns base-2", () => {
    expect(nextSlug("intro-to-react", 1)).toBe("intro-to-react-2");
  });

  it("attempt 2 returns base-3", () => {
    expect(nextSlug("intro-to-react", 2)).toBe("intro-to-react-3");
  });

  it("keeps the suffixed slug within the 60-char cap by truncating the base", () => {
    const base = "a".repeat(60);
    const result = nextSlug(base, 1);
    expect(result.length).toBeLessThanOrEqual(60);
    expect(result).toBe("a".repeat(58) + "-2");
  });

  it("does not truncate when base + suffix already fits", () => {
    const base = "a".repeat(50);
    const result = nextSlug(base, 1);
    expect(result).toBe(base + "-2");
  });
});
