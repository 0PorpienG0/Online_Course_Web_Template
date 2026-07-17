import { cn } from "@/shared/utils/cn"

// Calm loading placeholder. `prefers-reduced-motion` is honored globally
// (see DESIGN.md Accessibility > Motion); this component only owns the pulse.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  )
}

export { Skeleton }
