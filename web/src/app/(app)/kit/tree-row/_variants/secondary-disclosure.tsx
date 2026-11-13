"use client";

/**
 * v3's inline disclosure toggle — split into its own client-boundary file
 * for the same reason as kebab-menu.tsx: keeps tree-row-variants.tsx (the
 * server-evaluable `treeRowVariants` data array) free of a top-level
 * "use client".
 */

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import { Button } from "@/shared/ui/button";

export function SecondaryDisclosure({
  ariaLabel,
  children,
}: {
  ariaLabel: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "ซ่อนตัวเลือกเพิ่มเติม" : "ตัวเลือกเพิ่มเติม"}
        {open ? <ChevronUp aria-hidden className="size-3.5" /> : <ChevronDown aria-hidden className="size-3.5" />}
      </Button>
      {open && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
