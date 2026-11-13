import { Skeleton } from "@/shared/ui/skeleton";

// Route-level loading state for the DB-bound /admin dashboard (DESIGN.md:
// calm skeleton on the page surface, no layout jump — mirrors the rendered
// dashboard's title row, stat tiles, and panel grid).
export default function AdminDashboardLoading() {
  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-11 w-72" />
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
        <Skeleton className="h-56 lg:col-span-2" />
      </div>
    </section>
  );
}
