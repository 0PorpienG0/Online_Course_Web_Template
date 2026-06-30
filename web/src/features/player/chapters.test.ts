// Pure-logic unit tests for chapters.ts — normalizeChapters and chapterIndexAt.
//
// normalizeChapters edge cases (mirrors the 9-step normalization spec):
//   1. undefined raw / empty []          → []
//   2. duration 0 / NaN / ≤ 0 / Infinity → []
//   3. single chapter                    → [] (step 9 below-2 fallback)
//   4. two raw chapters, first start > 0 → synthesized 0:00 "Intro" → 3 chapters
//   5. duplicate starts                  → first entry kept, later dupes dropped
//   6. out-of-order input                → sorted ascending
//   7. start >= duration                 → dropped (step 3)
//   8. ends derived; last end = duration  (step 7)
//   9. zero-length (end <= start)        → dropped (step 8 safety net)
//
// chapterIndexAt edge cases:
//   empty array            → -1
//   exact boundary         → time === chapter.start lands IN that chapter
//   time < 0               → clamps to first chapter (index 0)
//   time past duration     → clamps to last chapter

import { describe, it, expect } from "vitest";
import {
  normalizeChapters,
  chapterIndexAt,
  SYNTHESIZED_FIRST_TITLE,
  dbChaptersToProps,
  type DbChapterRow,
} from "./chapters";

// ---------------------------------------------------------------------------
// normalizeChapters — empty / undefined input
// ---------------------------------------------------------------------------

describe("normalizeChapters — empty / undefined raw", () => {
  it("returns [] for undefined raw", () => {
    expect(normalizeChapters(undefined, 100)).toEqual([]);
  });

  it("returns [] for an empty raw array", () => {
    expect(normalizeChapters([], 100)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// normalizeChapters — invalid duration (step 1)
// ---------------------------------------------------------------------------

describe("normalizeChapters — invalid duration", () => {
  it("returns [] when duration is 0", () => {
    expect(normalizeChapters([{ start: 0, title: "A" }], 0)).toEqual([]);
  });

  it("returns [] when duration is NaN", () => {
    expect(normalizeChapters([{ start: 0, title: "A" }], NaN)).toEqual([]);
  });

  it("returns [] when duration is negative", () => {
    expect(normalizeChapters([{ start: 0, title: "A" }], -10)).toEqual([]);
  });

  it("returns [] when duration is Infinity (non-finite)", () => {
    expect(normalizeChapters([{ start: 0, title: "A" }], Infinity)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// normalizeChapters — below-2 fallback (step 9)
// ---------------------------------------------------------------------------

describe("normalizeChapters — single chapter fallback", () => {
  it("returns [] for a single chapter starting at 0 (no synthesis, length 1 < 2)", () => {
    expect(normalizeChapters([{ start: 0, title: "A" }], 60)).toEqual([]);
  });

  it("returns 2 chapters when a single raw chapter has start > 0 (synthesis adds Intro)", () => {
    // Synthesis brings total to 2 — just at the threshold, so it is NOT [].
    const result = normalizeChapters([{ start: 10, title: "A" }], 100);
    expect(result).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// normalizeChapters — synthesized leading chapter (step 6)
// ---------------------------------------------------------------------------

describe("normalizeChapters — synthesized leading chapter", () => {
  it("SYNTHESIZED_FIRST_TITLE constant is 'Intro'", () => {
    expect(SYNTHESIZED_FIRST_TITLE).toBe("Intro");
  });

  it("prepends 'Intro' at 0 when earliest start > 0 (two raw → three result)", () => {
    const raw = [
      { start: 10, title: "A" },
      { start: 30, title: "B" },
    ];
    const result = normalizeChapters(raw, 100);

    expect(result).toHaveLength(3);
    expect(result[0].start).toBe(0);
    expect(result[0].title).toBe(SYNTHESIZED_FIRST_TITLE);
    expect(result[0].end).toBe(10); // synthesized chapter ends where "A" starts
  });

  it("does NOT synthesize when the first chapter already starts at 0", () => {
    const raw = [
      { start: 0, title: "First" },
      { start: 30, title: "Second" },
    ];
    const result = normalizeChapters(raw, 100);

    expect(result).toHaveLength(2);
    expect(result[0].title).toBe("First");
  });
});

// ---------------------------------------------------------------------------
// normalizeChapters — duplicate starts (step 5)
// ---------------------------------------------------------------------------

describe("normalizeChapters — duplicate starts collapsed", () => {
  it("keeps the FIRST entry when two chapters share the same start", () => {
    const raw = [
      { start: 10, title: "First-at-10" },
      { start: 10, title: "Second-at-10" },
      { start: 40, title: "C" },
    ];
    const result = normalizeChapters(raw, 100);

    // Synthesis prepends Intro (start=10 is earliest > 0), so 3 chapters total.
    expect(result).toHaveLength(3);
    // The chapter at start=10 should be "First-at-10".
    expect(result[1].start).toBe(10);
    expect(result[1].title).toBe("First-at-10");
  });

  it("collapses three identical starts to one", () => {
    const raw = [
      { start: 0, title: "A" },
      { start: 0, title: "B" },
      { start: 0, title: "C" },
      { start: 50, title: "D" },
    ];
    const result = normalizeChapters(raw, 100);

    expect(result).toHaveLength(2);
    expect(result[0].title).toBe("A"); // first at start=0 kept
  });
});

// ---------------------------------------------------------------------------
// normalizeChapters — out-of-order input (step 4)
// ---------------------------------------------------------------------------

describe("normalizeChapters — out-of-order input sorted", () => {
  it("sorts chapters ascending by start regardless of input order", () => {
    const raw = [
      { start: 60, title: "C" },
      { start: 0, title: "A" },
      { start: 30, title: "B" },
    ];
    const result = normalizeChapters(raw, 100);

    expect(result.map((c) => c.start)).toEqual([0, 30, 60]);
    expect(result.map((c) => c.title)).toEqual(["A", "B", "C"]);
  });

  it("deduplicates correctly after sorting unsorted dupes", () => {
    // Dupes arrive unsorted — after sort they are adjacent, then deduped.
    const raw = [
      { start: 30, title: "B-second" },
      { start: 0, title: "A" },
      { start: 30, title: "B-first" }, // "first" in input but first after sort at start=30
    ];
    // sorted by start: [0:"A", 30:"B-second", 30:"B-first"] — wait, stable sort:
    // the two start=30 entries keep input order after sort, so "B-second" is first.
    // dedup keeps the first at each start → "B-second".
    const result = normalizeChapters(raw, 100);

    expect(result).toHaveLength(2);
    expect(result[0].start).toBe(0);
    expect(result[1].start).toBe(30);
    // "B-second" appears first in input at start=30 (sort is stable).
    expect(result[1].title).toBe("B-second");
  });
});

// ---------------------------------------------------------------------------
// normalizeChapters — start >= duration dropped (step 3) + bad starts (step 2)
// ---------------------------------------------------------------------------

describe("normalizeChapters — invalid starts dropped", () => {
  it("drops a chapter whose start equals duration", () => {
    const raw = [
      { start: 0, title: "A" },
      { start: 60, title: "B" },
      { start: 100, title: "C" }, // start === duration
    ];
    const result = normalizeChapters(raw, 100);

    expect(result).toHaveLength(2);
    expect(result.every((c) => c.start < 100)).toBe(true);
  });

  it("drops a chapter whose start exceeds duration", () => {
    const raw = [
      { start: 0, title: "A" },
      { start: 200, title: "B" }, // well past duration
    ];
    // Only "A" survives → 1 chapter < 2 → [].
    expect(normalizeChapters(raw, 100)).toEqual([]);
  });

  it("drops entries with non-finite or negative starts (step 2)", () => {
    const raw = [
      { start: -5, title: "Negative" },
      { start: Infinity, title: "Infinite" },
      { start: NaN, title: "NaN" },
      { start: 0, title: "A" },
      { start: 40, title: "B" },
    ];
    const result = normalizeChapters(raw, 100);

    expect(result).toHaveLength(2);
    expect(result[0].title).toBe("A");
    expect(result[1].title).toBe("B");
  });
});

// ---------------------------------------------------------------------------
// normalizeChapters — ends derived correctly (step 7)
// ---------------------------------------------------------------------------

describe("normalizeChapters — ends derived correctly", () => {
  it("each chapter's end equals the next chapter's start", () => {
    const raw = [
      { start: 0, title: "A" },
      { start: 30, title: "B" },
      { start: 70, title: "C" },
    ];
    const result = normalizeChapters(raw, 100);

    expect(result[0].end).toBe(30);
    expect(result[1].end).toBe(70);
  });

  it("the last chapter's end equals duration", () => {
    const raw = [
      { start: 0, title: "A" },
      { start: 50, title: "B" },
    ];
    const result = normalizeChapters(raw, 120);

    expect(result[result.length - 1].end).toBe(120);
  });

  it("synthesized leading chapter's end equals the first raw chapter's start", () => {
    const raw = [
      { start: 15, title: "A" },
      { start: 45, title: "B" },
    ];
    const result = normalizeChapters(raw, 90);

    // result[0] = Intro (synthesized), result[1] = A, result[2] = B
    expect(result[0].end).toBe(15);
    expect(result[1].end).toBe(45);
    expect(result[2].end).toBe(90);
  });
});

// ---------------------------------------------------------------------------
// normalizeChapters — zero-length safety net (step 8)
// ---------------------------------------------------------------------------

describe("normalizeChapters — no zero-length chapters in output (step 8)", () => {
  it("output never contains a chapter with end <= start", () => {
    const raw = [
      { start: 0, title: "A" },
      { start: 30, title: "B" },
      { start: 60, title: "C" },
    ];
    const result = normalizeChapters(raw, 100);

    for (const c of result) {
      expect(c.end).toBeGreaterThan(c.start);
    }
  });

  it("all chapters in synthesized output are non-zero-length", () => {
    const raw = [
      { start: 10, title: "A" },
      { start: 50, title: "B" },
    ];
    const result = normalizeChapters(raw, 100);

    for (const c of result) {
      expect(c.end).toBeGreaterThan(c.start);
    }
  });
});

// ---------------------------------------------------------------------------
// chapterIndexAt — empty array
// ---------------------------------------------------------------------------

describe("chapterIndexAt — empty array", () => {
  it("returns -1 for an empty chapters array at any time", () => {
    expect(chapterIndexAt([], 0)).toBe(-1);
    expect(chapterIndexAt([], 30)).toBe(-1);
    expect(chapterIndexAt([], -1)).toBe(-1);
    expect(chapterIndexAt([], 9999)).toBe(-1);
  });
});

// ---------------------------------------------------------------------------
// chapterIndexAt — boundary semantics (start <= time < end)
// ---------------------------------------------------------------------------

describe("chapterIndexAt — exact boundary lands IN the chapter", () => {
  const chapters = [
    { start: 0, end: 30, title: "A" },
    { start: 30, end: 60, title: "B" },
    { start: 60, end: 100, title: "C" },
  ];

  it("time at chapter 0 start (0) returns 0", () => {
    expect(chapterIndexAt(chapters, 0)).toBe(0);
  });

  it("time at chapter 1 start (30) returns 1, not 0", () => {
    expect(chapterIndexAt(chapters, 30)).toBe(1);
  });

  it("time at chapter 2 start (60) returns 2, not 1", () => {
    expect(chapterIndexAt(chapters, 60)).toBe(2);
  });

  it("time just before a boundary stays in the previous chapter", () => {
    expect(chapterIndexAt(chapters, 29.9)).toBe(0);
    expect(chapterIndexAt(chapters, 59.9)).toBe(1);
  });

  it("time mid-chapter returns correct index", () => {
    expect(chapterIndexAt(chapters, 15)).toBe(0);
    expect(chapterIndexAt(chapters, 45)).toBe(1);
    expect(chapterIndexAt(chapters, 80)).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// chapterIndexAt — time before 0 (clamp to first)
// ---------------------------------------------------------------------------

describe("chapterIndexAt — time before 0 clamps to first chapter", () => {
  const chapters = [
    { start: 0, end: 30, title: "A" },
    { start: 30, end: 60, title: "B" },
  ];

  it("time = -1 returns 0", () => {
    expect(chapterIndexAt(chapters, -1)).toBe(0);
  });

  it("time = -99 returns 0", () => {
    expect(chapterIndexAt(chapters, -99)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// chapterIndexAt — time past duration clamps to last chapter
// ---------------------------------------------------------------------------

describe("chapterIndexAt — time past duration clamps to last chapter", () => {
  const chapters = [
    { start: 0, end: 30, title: "A" },
    { start: 30, end: 60, title: "B" },
    { start: 60, end: 100, title: "C" },
  ];

  it("time = duration (100) clamps to last index (2)", () => {
    expect(chapterIndexAt(chapters, 100)).toBe(2);
  });

  it("time well past duration clamps to last index", () => {
    expect(chapterIndexAt(chapters, 999)).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// dbChaptersToProps — 1:1 DB-row → Chapter mapping
// ---------------------------------------------------------------------------

describe("dbChaptersToProps — maps DB rows to Chapter shape", () => {
  it("returns [] for an empty input array", () => {
    expect(dbChaptersToProps([])).toEqual([]);
  });

  it("maps startSeconds -> start and preserves title for a single row", () => {
    const rows: DbChapterRow[] = [{ startSeconds: 42, title: "Overview" }];
    expect(dbChaptersToProps(rows)).toEqual([{ start: 42, title: "Overview" }]);
  });

  it("returns the same number of elements as the input array", () => {
    const rows: DbChapterRow[] = [
      { startSeconds: 0, title: "Intro" },
      { startSeconds: 30, title: "Section A" },
      { startSeconds: 90, title: "Section B" },
    ];
    expect(dbChaptersToProps(rows)).toHaveLength(3);
  });

  it("preserves input order exactly — does NOT sort (out-of-order rows stay out of order)", () => {
    // Deliberately pass rows that are NOT sorted by startSeconds.
    const rows: DbChapterRow[] = [
      { startSeconds: 90, title: "Last" },
      { startSeconds: 0, title: "First" },
      { startSeconds: 45, title: "Middle" },
    ];
    const result = dbChaptersToProps(rows);

    expect(result[0]).toEqual({ start: 90, title: "Last" });
    expect(result[1]).toEqual({ start: 0, title: "First" });
    expect(result[2]).toEqual({ start: 45, title: "Middle" });
  });

  it("does not mutate the input array", () => {
    const rows: DbChapterRow[] = [
      { startSeconds: 10, title: "A" },
      { startSeconds: 20, title: "B" },
    ];
    const original = rows.map((r) => ({ ...r }));
    dbChaptersToProps(rows);

    expect(rows).toEqual(original);
  });
});
