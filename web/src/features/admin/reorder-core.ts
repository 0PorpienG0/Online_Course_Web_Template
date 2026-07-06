// T5-core: pure order-arithmetic helpers for the admin course-tree (sections
// + lessons). No Prisma, no "server-only" — mirrors slug-core.ts's "small pure
// helper, unit-tested in isolation, consumed by content-node-core.ts" shape.
//
// CQ2 (locked): a new sibling NEVER gets the schema default order=0 — it is
// always max(sibling order)+1. Reordering swaps two ADJACENT siblings' order
// values (never renumbers the whole list), and the swap is applied inside a
// single prisma.$transaction by the caller (content-node-core.ts /
// stores.ts's reorderSwap) so a mid-swap failure can't leave both rows with
// the same order.

export function nextOrder(siblings: { order: number }[]): number {
  if (siblings.length === 0) {
    return 1;
  }
  return Math.max(...siblings.map((s) => s.order)) + 1;
}

export interface SwapPair {
  a: { id: string; order: number };
  b: { id: string; order: number };
}

/**
 * Given the full sibling set (any order), find `id` and exchange its `order`
 * with its adjacent neighbor in the given direction. Returns null when the
 * move is a no-op: `id` not found, a single-element list, moving the first
 * item up, or moving the last item down.
 */
export function swap(
  siblings: { id: string; order: number }[],
  id: string,
  direction: "up" | "down",
): SwapPair | null {
  const sorted = [...siblings].sort((x, y) => x.order - y.order);
  const index = sorted.findIndex((s) => s.id === id);
  if (index === -1) {
    return null;
  }

  const neighborIndex = direction === "up" ? index - 1 : index + 1;
  if (neighborIndex < 0 || neighborIndex >= sorted.length) {
    return null;
  }

  const current = sorted[index];
  const neighbor = sorted[neighborIndex];

  return {
    a: { id: current.id, order: neighbor.order },
    b: { id: neighbor.id, order: current.order },
  };
}
