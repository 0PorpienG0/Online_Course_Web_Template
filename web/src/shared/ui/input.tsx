import { cn } from "@/shared/utils/cn"

// Minimal text input aligned to the shadcn/base-nova design tokens (same ring /
// border / disabled treatment as Button). Shared because the login form, signup,
// and later checkout all need it.
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-10 pointer-coarse:h-11 w-full rounded-lg border border-input bg-background px-3 py-1 text-base sm:text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
        className
      )}
      {...props}
    />
  )
}

export { Input }
