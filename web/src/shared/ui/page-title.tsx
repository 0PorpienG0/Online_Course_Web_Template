import { cn } from "@/shared/utils/cn"

function PageTitle({ className, ...props }: React.ComponentProps<"h1">) {
  return (
    <h1
      data-slot="page-title"
      className={cn("text-3xl font-semibold tracking-tight", className)}
      {...props}
    />
  )
}

export { PageTitle }
