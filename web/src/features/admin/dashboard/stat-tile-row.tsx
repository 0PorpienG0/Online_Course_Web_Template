import Link from "next/link";

import { Card } from "@/shared/ui/card";
import { ADMIN_COPY } from "./admin-copy";
import type { InventoryCounts } from "./types";

// StatTileRow — the inventory stat tiles (decision 7c: "the number IS the
// content"; decision 4c: "every number is a door"). Three deep-linked tiles,
// quiet and card-bordered: the count is the loud element, the Thai label is
// quiet, and the whole tile is the click target into the relevant admin
// surface.

interface StatTileConfig {
  key: keyof InventoryCounts;
  href: string;
  label: string;
}

const TILES: readonly StatTileConfig[] = [
  { key: "students", href: "/admin/revoke", label: ADMIN_COPY.inventory.students },
  { key: "courses", href: "/admin/courses", label: ADMIN_COPY.inventory.courses },
  {
    key: "activeEnrollments",
    href: "/admin/enroll",
    label: ADMIN_COPY.inventory.activeEnrollments,
  },
];

export function StatTileRow({ counts }: { counts: InventoryCounts }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {TILES.map((tile) => (
        <Link key={tile.key} href={tile.href} className="group block">
          <Card className="flex flex-col gap-1 px-6 py-5 transition-shadow hover:shadow-md">
            <span className="text-3xl font-semibold tracking-tight tabular-nums group-hover:text-primary">
              {counts[tile.key]}
            </span>
            <span className="text-sm text-muted-foreground">{tile.label}</span>
          </Card>
        </Link>
      ))}
    </div>
  );
}
