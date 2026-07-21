import Link from "next/link";
import {
  BookOpen,
  KeyRound,
  MonitorX,
  UserMinus,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

import type { AdminSurface } from "../admin-surfaces";
import type { AdminAction } from "../types";
import { ADMIN_COPY } from "./admin-copy";

// Decision 4c — the hub survives as a compact quick-actions strip (icon+label
// row, NOT full cards) so every admin surface stays reachable on a zero-data
// fresh install. Role scoping happens upstream: the page passes
// adminSurfacesForRole(role) and this strip renders exactly what it's given.
// Labels come from the frozen Thai glossary, keyed by the surface's action;
// icons are hairline monochrome + aria-hidden per DESIGN.md (structure, not
// content — the Thai label carries the meaning).

const ACTION_ICONS: Partial<Record<AdminAction, LucideIcon>> = {
  createCourse: BookOpen,
  enroll: UserPlus,
  register: KeyRound,
  revoke: UserMinus,
  forceRelease: MonitorX,
};

export function QuickActionsStrip({ surfaces }: { surfaces: AdminSurface[] }) {
  if (surfaces.length === 0) return null;

  return (
    <nav className="flex flex-wrap gap-2">
      {surfaces.map((surface) => {
        const Icon = ACTION_ICONS[surface.action];
        const label =
          ADMIN_COPY.actions[
            surface.action as keyof typeof ADMIN_COPY.actions
          ] ?? surface.label;

        return (
          <Link
            key={surface.href}
            href={surface.href}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3.5 text-sm font-medium transition-colors hover:bg-muted"
          >
            {Icon ? (
              <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
            ) : null}
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
