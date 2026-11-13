import type { LucideIcon } from "lucide-react";

import { cn } from "@/shared/utils/cn";

// The empty pattern from DESIGN.md ("Interaction States → Empty"), promoted off
// the kit board as the centered-card candidate. Warm, not blank: a one-line
// heading, a plain sentence of what to do next, and at most ONE action — or no
// action at all when the user is powerless and the copy should point at their
// tutor instead. The glyph is a hairline muted icon on a muted tile; a
// decorative illustration here would be a design-system violation.
function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  icon?: LucideIcon;
  title: React.ReactNode;
  description: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div
      data-slot="empty-state"
      data-testid="empty-state"
      className={cn(
        "mx-auto max-w-sm space-y-3 rounded-lg border border-border bg-background p-6 text-center",
        className
      )}
      {...props}
    >
      {Icon && (
        <div
          data-testid="empty-state-glyph"
          aria-hidden="true"
          className="mx-auto flex size-10 items-center justify-center rounded-md bg-muted"
        >
          <Icon className="size-5 text-muted-foreground" />
        </div>
      )}
      <h3 className="text-base font-semibold tracking-tight">{title}</h3>
      <p className="text-sm text-muted-foreground">{description}</p>
      {action && (
        <div data-testid="empty-state-action" className="flex justify-center pt-1">
          {action}
        </div>
      )}
    </div>
  );
}

export { EmptyState };
