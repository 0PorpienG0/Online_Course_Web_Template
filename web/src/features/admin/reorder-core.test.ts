import { describe, it, expect } from "vitest";
import { nextOrder, swap } from "./reorder-core";

// T5-core: pure order-arithmetic helpers used by content-node-core.ts.
// No I/O, no prisma — same "-core" convention as slug-core.ts.

describe("nextOrder", () => {
  it("empty siblings -> 1", () => {
    expect(nextOrder([])).toBe(1);
  });

  it("non-empty siblings -> max(order)+1", () => {
    expect(nextOrder([{ order: 1 }, { order: 3 }, { order: 2 }])).toBe(4);
  });

  it("single sibling -> its order + 1", () => {
    expect(nextOrder([{ order: 5 }])).toBe(6);
  });
});

describe("swap", () => {
  const siblings = [
    { id: "a", order: 1 },
    { id: "b", order: 2 },
    { id: "c", order: 3 },
  ];

  it("moving a middle item up -> exchanges order with the previous sibling", () => {
    const result = swap(siblings, "b", "up");
    expect(result).toEqual({
      a: { id: "b", order: 1 },
      b: { id: "a", order: 2 },
    });
  });

  it("moving a middle item down -> exchanges order with the next sibling", () => {
    const result = swap(siblings, "b", "down");
    expect(result).toEqual({
      a: { id: "b", order: 3 },
      b: { id: "c", order: 2 },
    });
  });

  it("moving the first item up -> no-op (null)", () => {
    expect(swap(siblings, "a", "up")).toBeNull();
  });

  it("moving the last item down -> no-op (null)", () => {
    expect(swap(siblings, "c", "down")).toBeNull();
  });

  it("single-element list -> no-op regardless of direction", () => {
    const single = [{ id: "only", order: 1 }];
    expect(swap(single, "only", "up")).toBeNull();
    expect(swap(single, "only", "down")).toBeNull();
  });

  it("id not found -> no-op (null)", () => {
    expect(swap(siblings, "nonexistent", "up")).toBeNull();
    expect(swap(siblings, "nonexistent", "down")).toBeNull();
  });

  it("unsorted input siblings are sorted by order before computing adjacency", () => {
    const unsorted = [
      { id: "c", order: 3 },
      { id: "a", order: 1 },
      { id: "b", order: 2 },
    ];
    const result = swap(unsorted, "b", "up");
    expect(result).toEqual({
      a: { id: "b", order: 1 },
      b: { id: "a", order: 2 },
    });
  });
});
