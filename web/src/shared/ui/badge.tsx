import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/shared/utils/cn"

const badgeVariants = cva(
  // px-2.5 py-1, not the tighter px-2 py-0.5: DESIGN.md's density is
  // "comfortable → spacious", and Thai stacks vowels and tone marks above and
  // below the baseline, so a tight box crowds them.
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums",
  {
    variants: {
      variant: {
        outline: "border-border bg-transparent text-foreground",
        neutral: "border-transparent bg-muted text-muted-foreground",
        accent: "border-transparent bg-accent text-accent-foreground",
        warning: "border-warning/30 bg-warning/10 text-foreground",
        success: "border-success/30 bg-success/10 text-foreground",
      },
    },
    defaultVariants: {
      variant: "outline",
    },
  }
)

function Badge({
  className,
  variant = "outline",
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant, className }))}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
