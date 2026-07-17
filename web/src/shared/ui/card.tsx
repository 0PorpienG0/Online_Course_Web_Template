import { cn } from "@/shared/utils/cn"

// Generic Card primitive — consolidates the `rounded-xl border border-border
// bg-background shadow-sm` idiom hand-rolled in stat-strip.tsx and
// dashboard-empty-state.tsx. Composable: Card > CardHeader (title left,
// CardAction right) > CardContent. No variants — plain functional components,
// mirroring button.tsx's data-slot convention.

function Card({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn("rounded-xl border border-border bg-background shadow-sm", className)}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn("flex items-center justify-between gap-2 px-6 py-5", className)}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
  return (
    <h3
      data-slot="card-title"
      className={cn("text-base font-semibold tracking-tight", className)}
      {...props}
    />
  )
}

// Right-aligned header slot for an overflow link/count.
function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("px-6 pb-6", className)} {...props} />
}

export { Card, CardHeader, CardTitle, CardAction, CardContent }
