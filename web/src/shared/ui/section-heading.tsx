import { cn } from "@/shared/utils/cn"

function SectionHeading({ className, ...props }: React.ComponentProps<"h2">) {
  return (
    <h2
      data-slot="section-heading"
      className={cn("text-xl font-semibold tracking-tight", className)}
      {...props}
    />
  )
}

export { SectionHeading }
